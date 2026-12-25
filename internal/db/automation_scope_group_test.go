package db

import (
	"context"
	"fmt"
	"sync/atomic"
	"testing"
)

func TestMatchAccountScopeRulesGroupAndExclude(t *testing.T) {
	allRule := AutomationRule{
		ID:          1,
		TriggerType: "order_paid",
		ConfigJSON:  `{"allow_all_items":true,"exclude_item_ids":["item-excluded"]}`,
	}
	groupRule := AutomationRule{
		ID:          2,
		TriggerType: "order_paid",
		ConfigJSON:  `{"item_ids":["item-a","item-b"]}`,
	}
	unconfirmedAllRule := AutomationRule{
		ID:          3,
		TriggerType: "order_paid",
		ConfigJSON:  `{}`,
	}

	rules := []AutomationRule{allRule, groupRule, unconfirmedAllRule}

	// 1. 分组商品命中 groupRule（优先级高于全店兜底）
	got := matchAccountScopeRules(rules, "item-a", "order_paid")
	if len(got) != 1 || got[0].ID != 2 {
		t.Fatalf("expected groupRule (ID=2) for item-a, got %+v", got)
	}

	// 2. 被排除商品直接跳过，不触发全店规则
	got = matchAccountScopeRules(rules, "item-excluded", "order_paid")
	if len(got) != 0 {
		t.Fatalf("expected no rule for item-excluded, got %+v", got)
	}

	// 3. 普通未排除且未分组商品回退到全店规则
	got = matchAccountScopeRules(rules, "item-normal", "order_paid")
	if len(got) != 1 || got[0].ID != 1 {
		t.Fatalf("expected allRule (ID=1) for item-normal, got %+v", got)
	}
}

func TestPhysicalItemAutoExcludedFromAllItemsPaidDelivery(t *testing.T) {
	for _, target := range allTestTargets(t) {
		t.Run(target.name, func(t *testing.T) {
			defer target.cleanup()
			ctx := context.Background()
			store := target.store
			accountID := fmt.Sprintf("phys_guard_%s_%d", target.name, atomic.AddUint64(&multidbCounter, 1))
			created, err := store.Users.Create(ctx, accountID, accountID+"@example.com", "test-only-password")
			if err != nil || !created {
				t.Fatalf("create user failed: %v", err)
			}
			user, err := store.Users.GetByUsername(ctx, accountID)
			if err != nil {
				t.Fatal(err)
			}
			if err := store.Cookies.Save(ctx, accountID, "unb=test", user.ID); err != nil {
				t.Fatal(err)
			}

			// 1. 已有全店通用自动发货规则，发布实体商品后自动写入 exclude_item_ids
			allRuleID, err := store.Automation.Create(ctx, AutomationRuleInput{
				UserID:      user.ID,
				CookieID:    accountID,
				ItemID:      "",
				Name:        "全店自动发货",
				TriggerType: "order_paid",
				Enabled:     true,
				Priority:    100,
				ConfigJSON:  `{"allow_all_items":true}`,
				Actions:     []AutomationActionInput{{ActionType: "send_text", MessageTemplate: "虚拟网盘链接", Enabled: true}},
			})
			if err != nil {
				t.Fatal(err)
			}
			if err := store.Automation.ExcludeItemFromAccountPaidRules(ctx, user.ID, accountID, "phys-item-1"); err != nil {
				t.Fatalf("ExcludeItemFromAccountPaidRules failed: %v", err)
			}
			matched, err := store.Automation.Match(ctx, accountID, "phys-item-1", "order_paid")
			if err != nil || len(matched) != 0 {
				t.Fatalf("expected physical item phys-item-1 to be excluded, got %+v err=%v", matched, err)
			}
			// 虚拟商品仍正常命中全店规则
			matchedVirt, err := store.Automation.Match(ctx, accountID, "virt-item-1", "order_paid")
			if err != nil || len(matchedVirt) != 1 || matchedVirt[0].ID != allRuleID {
				t.Fatalf("expected virtual item virt-item-1 to match allRuleID=%d, got %+v err=%v", allRuleID, matchedVirt, err)
			}

			// 2. 先发布实体商品（item_detail 标记 is_virtual=false），后新建全店规则，同样不得误触发虚拟自动发货
			physItem2 := ItemInfoRow{
				CookieID:   accountID,
				ItemID:     "phys-item-2",
				ItemTitle:  "二手显示器",
				ItemDetail: `{"is_virtual":false}`,
			}
			if err := store.Items.Upsert(ctx, &physItem2); err != nil {
				t.Fatal(err)
			}
			matchedPhys2, err := store.Automation.Match(ctx, accountID, "phys-item-2", "order_paid")
			if err != nil || len(matchedPhys2) != 0 {
				t.Fatalf("expected known physical item phys-item-2 to skip all-items fallback, got %+v err=%v", matchedPhys2, err)
			}
		})
	}
}
