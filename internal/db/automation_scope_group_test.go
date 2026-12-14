package db

import "testing"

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
