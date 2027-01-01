package automation

import (
	"context"
	"testing"

	"xianyu-go/internal/db"
	"xianyu-go/internal/xianyu/mtop"
)

type verifiedPolishStubClient struct {
	states      []*mtop.PolishState
	stateIdx    int
	polishCalls []bool
	itemsPage   *mtop.ItemListResult
}

func (s *verifiedPolishStubClient) RateBuyer(context.Context, string, string, string) (*mtop.AccountTaskResult, error) {
	return &mtop.AccountTaskResult{Success: true}, nil
}

func (s *verifiedPolishStubClient) FetchAllItems(context.Context, string, int, int) (*mtop.ItemListResult, error) {
	return &mtop.ItemListResult{}, nil
}

func (s *verifiedPolishStubClient) PolishItem(context.Context, string, string) (*mtop.AccountTaskResult, error) {
	return &mtop.AccountTaskResult{Success: true}, nil
}

func (s *verifiedPolishStubClient) FetchPolishState(context.Context, string) (*mtop.PolishState, error) {
	if s.stateIdx >= len(s.states) {
		return s.states[len(s.states)-1], nil
	}
	st := s.states[s.stateIdx]
	s.stateIdx++
	return st, nil
}

func (s *verifiedPolishStubClient) PolishAccount(_ context.Context, _ string, doTask bool) (*mtop.AccountTaskResult, error) {
	s.polishCalls = append(s.polishCalls, doTask)
	return &mtop.AccountTaskResult{Success: true, Message: "SUCCESS::调用成功"}, nil
}

func (s *verifiedPolishStubClient) FetchItemsPage(context.Context, string, int, int) (*mtop.ItemListResult, error) {
	if s.itemsPage != nil {
		return s.itemsPage, nil
	}
	return &mtop.ItemListResult{}, nil
}

func TestVerifiedAccountPolish_NormalPersonalAccountUsesDoTaskTrue(t *testing.T) {
	store, cleanup := newAutomationTestStore(t)
	defer cleanup()
	ctx := context.Background()

	stub := &verifiedPolishStubClient{
		states: []*mtop.PolishState{
			{AccountType: mtop.PolishAccountNormal, Polished: false},
			{AccountType: mtop.PolishAccountNormal, Polished: true},
		},
	}
	center := NewWithDependencies(store, testSenderProvider{sender: &testSender{}}, nil, CenterDependencies{AccountTaskClient: stub})
	if err := store.AccountTasks.Upsert(ctx, db.AccountTaskSettings{CookieID: "cid", AutoPolishEnabled: true, PolishTime: "09:00"}); err != nil {
		t.Fatal(err)
	}
	summary, err := center.RunAccountTask(ctx, "cid", TaskAutoPolish)
	if err != nil {
		t.Fatalf("RunAccountTask unexpected err: %v", err)
	}
	if len(stub.polishCalls) != 1 || !stub.polishCalls[0] {
		t.Fatalf("expected 1 PolishAccount call with doTask=true for normal personal account, got %v", stub.polishCalls)
	}
	if summary.Success != 1 || summary.Failed != 0 {
		t.Fatalf("unexpected summary: %+v", summary)
	}
}

func TestVerifiedAccountPolish_DetectsSilentUnchangedStateWhenItemsExist(t *testing.T) {
	store, cleanup := newAutomationTestStore(t)
	defer cleanup()
	ctx := context.Background()

	stub := &verifiedPolishStubClient{
		states: []*mtop.PolishState{
			{AccountType: mtop.PolishAccountShop, Polished: false},
			{AccountType: mtop.PolishAccountShop, Polished: false},
		},
		itemsPage: &mtop.ItemListResult{
			Items:        []mtop.ItemListItem{{ID: "item_1", Title: "测试在售商品"}},
			CurrentCount: 1,
		},
	}
	center := NewWithDependencies(store, testSenderProvider{sender: &testSender{}}, nil, CenterDependencies{AccountTaskClient: stub})
	if err := store.AccountTasks.Upsert(ctx, db.AccountTaskSettings{CookieID: "cid", AutoPolishEnabled: true, PolishTime: "09:00"}); err != nil {
		t.Fatal(err)
	}
	summary, err := center.RunAccountTask(ctx, "cid", TaskAutoPolish)
	if err == nil {
		t.Fatalf("expected error when platform state stayed unpolished despite active items")
	}
	if len(stub.polishCalls) != 1 || stub.polishCalls[0] {
		t.Fatalf("expected 1 PolishAccount call with doTask=false for shop account, got %v", stub.polishCalls)
	}
	if summary.Failed != 1 {
		t.Fatalf("expected Failed=1, got %+v", summary)
	}
}
