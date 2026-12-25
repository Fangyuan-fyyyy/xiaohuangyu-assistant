package db

import (
	"context"
	"encoding/json"
	"strings"
)

// ruleScopeConfig 解析规则扩展配置中的适用商品范围字段。
type ruleScopeConfig struct {
	// AllowAllItems 表示用户确认此内容可发给当前账号全部商品。
	AllowAllItems bool `json:"allow_all_items"`
	// ItemIDs 表示该规则绑定的多个指定商品（分组批量规则）。
	ItemIDs []string `json:"item_ids"`
	// ExcludeItemIDs 表示全店规则下需要跳过的商品（如实物/旧家电/不自动发货商品）。
	ExcludeItemIDs []string `json:"exclude_item_ids"`
}

func parseRuleScopeConfig(configJSON string) (ruleScopeConfig, bool) {
	if strings.TrimSpace(configJSON) == "" {
		return ruleScopeConfig{}, false
	}
	var scope ruleScopeConfig
	if err := json.Unmarshal([]byte(configJSON), &scope); err != nil {
		return ruleScopeConfig{}, false
	}
	return scope, true
}

func containsTrimmedID(ids []string, target string) bool {
	target = strings.TrimSpace(target)
	if target == "" {
		return false
	}
	for _, raw := range ids {
		if strings.TrimSpace(raw) == target {
			return true
		}
	}
	return false
}

func hasAnyTrimmedID(ids []string) bool {
	for _, raw := range ids {
		if strings.TrimSpace(raw) != "" {
			return true
		}
	}
	return false
}

// confirmedDeliveryRules 对 order_paid 的账号通用规则实施显式授权门禁；rules 为按优先级排列的候选。
// 商品级、分组指定商品及非付款规则保持既有范围；账号通配规则只有配置 allow_all_items=true 才可用于其他商品，解析失败拒绝兜底。
func confirmedDeliveryRules(rules []AutomationRule, triggerType string) []AutomationRule {
	if triggerType != "order_paid" {
		return rules
	}
	// confirmed 保存通过范围确认的候选，不修改调用方的规则快照。
	confirmed := make([]AutomationRule, 0, len(rules))
	// rule 是待核验的一个候选规则。
	for _, rule := range rules {
		if rule.ItemID != "" {
			confirmed = append(confirmed, rule)
			continue
		}
		scope, ok := parseRuleScopeConfig(rule.ConfigJSON)
		if !ok {
			continue
		}
		// 分组多选规则已显式指定商品集合，无需 allow_all_items。
		if hasAnyTrimmedID(scope.ItemIDs) || scope.AllowAllItems {
			confirmed = append(confirmed, rule)
		}
	}
	return confirmed
}

// matchAccountScopeRules 从账号级（item_id=""）候选中按优先级筛选：
// 1. 优先命中分组指定商品规则（config_json.item_ids 包含当前 itemID）；
// 2. 无分组命中时，再回退到全店通用规则（未配置 item_ids 且当前 itemID 不在 exclude_item_ids 中）。
func matchAccountScopeRules(rules []AutomationRule, itemID, triggerType string) []AutomationRule {
	groupMatched := make([]AutomationRule, 0)
	allItemsMatched := make([]AutomationRule, 0)
	for _, rule := range rules {
		scope, _ := parseRuleScopeConfig(rule.ConfigJSON)
		if hasAnyTrimmedID(scope.ItemIDs) {
			if itemID != "" && containsTrimmedID(scope.ItemIDs, itemID) {
				groupMatched = append(groupMatched, rule)
			}
			continue
		}
		if itemID != "" && containsTrimmedID(scope.ExcludeItemIDs, itemID) {
			continue
		}
		allItemsMatched = append(allItemsMatched, rule)
	}
	if len(groupMatched) > 0 {
		return groupMatched
	}
	return confirmedDeliveryRules(allItemsMatched, triggerType)
}

// isKnownPhysicalItem 检查本地商品扩展信息是否显式标记为实体商品（is_virtual=false）。
// 用于在买家拍下实体商品时拦截全店通用虚拟自动发货兜底，防止把快递实物单误点为无需物流虚拟发货。
func (a *AutomationRules) isKnownPhysicalItem(ctx context.Context, cookieID, itemID string) bool {
	cookieID = strings.TrimSpace(cookieID)
	itemID = strings.TrimSpace(itemID)
	if a == nil || a.DB == nil || cookieID == "" || itemID == "" {
		return false
	}
	var detailRaw string
	err := a.DB.QueryRowContext(ctx,
		`SELECT COALESCE(item_detail,'') FROM item_info WHERE cookie_id=? AND item_id=? AND deleted_at IS NULL`,
		cookieID, itemID,
	).Scan(&detailRaw)
	if err != nil || strings.TrimSpace(detailRaw) == "" {
		return false
	}
	var detail struct {
		IsVirtual *bool `json:"is_virtual"`
	}
	if json.Unmarshal([]byte(detailRaw), &detail) != nil || detail.IsVirtual == nil {
		return false
	}
	return !*detail.IsVirtual
}

// ExcludeItemFromAccountPaidRules 在实体商品发布成功后，自动把该 itemID 加入该账号所有全店通用付款发货规则的 exclude_item_ids 排除名单。
func (a *AutomationRules) ExcludeItemFromAccountPaidRules(ctx context.Context, userID int64, cookieID, itemID string) error {
	cookieID = strings.TrimSpace(cookieID)
	itemID = strings.TrimSpace(itemID)
	if a == nil || a.DB == nil || cookieID == "" || itemID == "" {
		return nil
	}
	rows, err := a.DB.QueryContext(ctx, `
SELECT id, COALESCE(config_json,'{}')
  FROM automation_rules
 WHERE deleted_at IS NULL
   AND user_id=?
   AND cookie_id=?
   AND item_id=''
   AND trigger_type='order_paid'`, userID, cookieID)
	if err != nil {
		return err
	}
	type rulePatch struct {
		id         int64
		configJSON string
	}
	patches := make([]rulePatch, 0)
	for rows.Next() {
		var id int64
		var cfgRaw string
		if scanErr := rows.Scan(&id, &cfgRaw); scanErr != nil {
			_ = rows.Close()
			return scanErr
		}
		scope, _ := parseRuleScopeConfig(cfgRaw)
		// 仅更新全店通用规则（未指定分组 item_ids），且尚未包含该 itemID。
		if hasAnyTrimmedID(scope.ItemIDs) || containsTrimmedID(scope.ExcludeItemIDs, itemID) {
			continue
		}
		rawMap := map[string]any{}
		if strings.TrimSpace(cfgRaw) != "" {
			_ = json.Unmarshal([]byte(cfgRaw), &rawMap)
		}
		nextExcludes := make([]string, 0, len(scope.ExcludeItemIDs)+1)
		for _, existing := range scope.ExcludeItemIDs {
			trimmed := strings.TrimSpace(existing)
			if trimmed != "" {
				nextExcludes = append(nextExcludes, trimmed)
			}
		}
		nextExcludes = append(nextExcludes, itemID)
		rawMap["exclude_item_ids"] = nextExcludes
		encoded, marshalErr := json.Marshal(rawMap)
		if marshalErr != nil {
			continue
		}
		patches = append(patches, rulePatch{id: id, configJSON: string(encoded)})
	}
	if rowsErr := rows.Err(); rowsErr != nil {
		_ = rows.Close()
		return rowsErr
	}
	_ = rows.Close()
	for _, p := range patches {
		if _, execErr := a.DB.ExecContext(ctx,
			`UPDATE automation_rules SET config_json=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`,
			p.configJSON, p.id,
		); execErr != nil {
			return execErr
		}
	}
	return nil
}
