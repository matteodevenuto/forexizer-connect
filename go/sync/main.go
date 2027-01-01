// Connect a MetaTrader account and print its closed trades.
// Go 1.21+, standard library only.
//
//	CONNECT_KEY=fxc_... go run ./sync mt5 12345678 Broker-Demo investor-password
package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

type apiError struct {
	Code      string `json:"code"`
	Message   string `json:"message"`
	AccountID string `json:"account_id"`
}

type accountResp struct {
	ID       string    `json:"id"`
	Status   string    `json:"status"`
	Error    string    `json:"error"`
	Balance  float64   `json:"balance"`
	Equity   float64   `json:"equity"`
	Currency string    `json:"currency"`
	ApiErr   *apiError `json:"error_obj"`
}

type createResp struct {
	ID    string    `json:"id"`
	Error *apiError `json:"error"`
}

type trade struct {
	CloseTime  string  `json:"close_time"`
	Symbol     string  `json:"symbol"`
	Side       string  `json:"side"`
	Volume     float64 `json:"volume"`
	Profit     float64 `json:"profit"`
	Commission float64 `json:"commission"`
	Swap       float64 `json:"swap"`
}

type tradesPage struct {
	Data       []trade `json:"data"`
	NextCursor *string `json:"next_cursor"`
}

var (
	client  = &http.Client{Timeout: 30 * time.Second}
	baseURL = strings.TrimRight(envOr("CONNECT_BASE_URL", "https://connect.forexizer.com/v1"), "/")
)

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func call(method, path string, payload any, out any, allowConflict bool) error {
	var body io.Reader
	if payload != nil {
		raw, err := json.Marshal(payload)
		if err != nil {
			return err
		}
		body = bytes.NewReader(raw)
	}
	req, err := http.NewRequest(method, baseURL+path, body)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+os.Getenv("CONNECT_KEY"))
	req.Header.Set("User-Agent", "forexizer-connect-go-example/1.0")
	if payload != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(res.Body)
	if err != nil {
		return err
	}
	if res.StatusCode >= 200 && res.StatusCode < 300 {
		return json.Unmarshal(raw, out)
	}
	var errWrap struct {
		Error *apiError `json:"error"`
	}
	_ = json.Unmarshal(raw, &errWrap)
	if allowConflict && res.StatusCode == 409 && errWrap.Error != nil && errWrap.Error.Code == "already_connected" {
		return json.Unmarshal(raw, out)
	}
	if errWrap.Error != nil {
		return fmt.Errorf("%d %s: %s", res.StatusCode, errWrap.Error.Code, errWrap.Error.Message)
	}
	return fmt.Errorf("HTTP %d: %s", res.StatusCode, strings.TrimSpace(string(raw)))
}

func main() {
	if os.Getenv("CONNECT_KEY") == "" {
		fatalf("Set CONNECT_KEY.")
	}
	if len(os.Args) < 5 {
		fatalf("Usage: go run ./sync <mt4|mt5> <login> <server> <investor-password>")
	}
	platform, login, server, password := os.Args[1], os.Args[2], os.Args[3], os.Args[4]

	// 1. Connect. If already connected with the same password, 409 returns account_id.
	var created createResp
	err := call("POST", "/accounts", map[string]string{
		"platform": platform, "login": login, "server": server, "password": password,
	}, &created, true)
	if err != nil {
		fatalf("connect: %v", err)
	}
	accountID := created.ID
	if accountID == "" && created.Error != nil {
		accountID = created.Error.AccountID
	}
	if accountID == "" {
		fatalf("already connected with a different password")
	}

	// 2. Wait for the first sync. In production, listen for the account.connected webhook instead.
	deadline := time.Now().Add(3 * time.Minute)
	var acc accountResp
	for {
		time.Sleep(3 * time.Second)
		if err := call("GET", "/accounts/"+url.PathEscape(accountID), nil, &acc, false); err != nil {
			fatalf("status: %v", err)
		}
		fmt.Println("status:", acc.Status)
		if acc.Status != "connecting" {
			break
		}
		if time.Now().After(deadline) {
			fatalf("timed out waiting for %s to connect", accountID)
		}
	}
	if acc.Status != "connected" {
		fatalf("%v", errors.New(acc.Error))
	}
	fmt.Printf("balance %.2f %s, equity %.2f\n", acc.Balance, acc.Currency, acc.Equity)

	// 3. Read every closed trade, page by page.
	cursor := ""
	for {
		q := url.Values{"limit": {"500"}}
		if cursor != "" {
			q.Set("cursor", cursor)
		}
		var page tradesPage
		if err := call("GET", "/accounts/"+url.PathEscape(accountID)+"/trades?"+q.Encode(), nil, &page, false); err != nil {
			fatalf("trades: %v", err)
		}
		for _, t := range page.Data {
			net := t.Profit + t.Commission + t.Swap
			fmt.Printf("%s %s %s %.2f %.2f\n", t.CloseTime, t.Symbol, t.Side, t.Volume, net)
		}
		if page.NextCursor == nil || *page.NextCursor == "" {
			break
		}
		cursor = *page.NextCursor
	}
}

func fatalf(format string, args ...any) {
	fmt.Fprintf(os.Stderr, format+"\n", args...)
	os.Exit(1)
}
