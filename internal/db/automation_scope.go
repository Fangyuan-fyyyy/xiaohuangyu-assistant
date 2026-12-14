package db

import (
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
