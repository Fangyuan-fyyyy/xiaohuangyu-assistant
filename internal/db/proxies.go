package db

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"
)

const proxyPasswordScope = "proxy-password"

// ProxyNode 表示数据库中的一条代理池节点配置及最近检测快照。
type ProxyNode struct {
	ID            string
	UserID        int64
	Name          string
	Protocol      string
	Host          string
	Port          int
	Username      string
	Password      string
	City          string
	Enabled       bool
	LastExitIP    string
	LastLocation  string
	LastISP       string
	LastLatencyMS int
	LastCheckOK   bool
	LastCheckErr  string
	LastCheckAt   int64
	CreatedAt     int64
	UpdatedAt     int64
}

// AccountProxyBinding 表示账号与代理节点的绑定关系。
type AccountProxyBinding struct {
	CookieID string
	UserID   int64
	Nickname string
	Remark   string
	ProxyID  string
}

// Proxies 提供代理池节点与账号代理绑定的数据库访问能力。
type Proxies struct {
	DB      *sql.DB
	Dialect Dialect
	codec   *secretCodec
}

func generateProxyID() (string, error) {
	var b [8]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	return "px_" + hex.EncodeToString(b[:]), nil
}

// ensureProxyPoolSchema 幂等确保 proxy_nodes 表与 cookies.proxy_id 列存在，兼容任意历史 goose 版本号。
func ensureProxyPoolSchema(ctx context.Context, sqlDB *sql.DB, dialect Dialect) error {
	switch dialect {
	case DialectPostgres:
		stmts := []string{
			`CREATE TABLE IF NOT EXISTS proxy_nodes (
				id VARCHAR(64) PRIMARY KEY,
				user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
				name VARCHAR(128) NOT NULL DEFAULT '',
				protocol VARCHAR(16) NOT NULL DEFAULT 'socks5',
				host VARCHAR(255) NOT NULL,
				port INTEGER NOT NULL,
				username VARCHAR(255) NOT NULL DEFAULT '',
				password TEXT NOT NULL DEFAULT '',
				city VARCHAR(64) NOT NULL DEFAULT '',
				enabled INTEGER NOT NULL DEFAULT 1,
				last_exit_ip VARCHAR(128) NOT NULL DEFAULT '',
				last_location VARCHAR(255) NOT NULL DEFAULT '',
				last_isp VARCHAR(128) NOT NULL DEFAULT '',
				last_latency_ms INTEGER NOT NULL DEFAULT 0,
				last_check_ok INTEGER NOT NULL DEFAULT 0,
				last_check_err VARCHAR(512) NOT NULL DEFAULT '',
				last_check_at BIGINT NOT NULL DEFAULT 0,
				created_at BIGINT NOT NULL DEFAULT 0,
				updated_at BIGINT NOT NULL DEFAULT 0
			)`,
			`CREATE INDEX IF NOT EXISTS idx_proxy_nodes_user_id ON proxy_nodes(user_id)`,
			`ALTER TABLE cookies ADD COLUMN IF NOT EXISTS proxy_id VARCHAR(64) NOT NULL DEFAULT ''`,
		}
		for _, s := range stmts {
			if _, err := sqlDB.ExecContext(ctx, s); err != nil {
				return err
			}
		}
	case DialectSQLite:
		if _, err := sqlDB.ExecContext(ctx, `CREATE TABLE IF NOT EXISTS proxy_nodes (
			id TEXT PRIMARY KEY,
			user_id INTEGER NOT NULL,
			name TEXT NOT NULL DEFAULT '',
			protocol TEXT NOT NULL DEFAULT 'socks5',
			host TEXT NOT NULL,
			port INTEGER NOT NULL,
			username TEXT NOT NULL DEFAULT '',
			password TEXT NOT NULL DEFAULT '',
			city TEXT NOT NULL DEFAULT '',
			enabled INTEGER NOT NULL DEFAULT 1,
			last_exit_ip TEXT NOT NULL DEFAULT '',
			last_location TEXT NOT NULL DEFAULT '',
			last_isp TEXT NOT NULL DEFAULT '',
			last_latency_ms INTEGER NOT NULL DEFAULT 0,
			last_check_ok INTEGER NOT NULL DEFAULT 0,
			last_check_err TEXT NOT NULL DEFAULT '',
			last_check_at INTEGER NOT NULL DEFAULT 0,
			created_at INTEGER NOT NULL DEFAULT 0,
			updated_at INTEGER NOT NULL DEFAULT 0,
			FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
		)`); err != nil {
			return err
		}
		_, _ = sqlDB.ExecContext(ctx, `CREATE INDEX IF NOT EXISTS idx_proxy_nodes_user_id ON proxy_nodes(user_id)`)
		_, _ = sqlDB.ExecContext(ctx, `ALTER TABLE cookies ADD COLUMN proxy_id TEXT NOT NULL DEFAULT ''`)
	case DialectMySQL:
		if _, err := sqlDB.ExecContext(ctx, `CREATE TABLE IF NOT EXISTS proxy_nodes (
			id VARCHAR(64) PRIMARY KEY,
			user_id BIGINT NOT NULL,
			name VARCHAR(128) NOT NULL DEFAULT '',
			protocol VARCHAR(16) NOT NULL DEFAULT 'socks5',
			host VARCHAR(255) NOT NULL,
			port INT NOT NULL,
			username VARCHAR(255) NOT NULL DEFAULT '',
			password TEXT NOT NULL,
			city VARCHAR(64) NOT NULL DEFAULT '',
			enabled INT NOT NULL DEFAULT 1,
			last_exit_ip VARCHAR(128) NOT NULL DEFAULT '',
			last_location VARCHAR(255) NOT NULL DEFAULT '',
			last_isp VARCHAR(128) NOT NULL DEFAULT '',
			last_latency_ms INT NOT NULL DEFAULT 0,
			last_check_ok INT NOT NULL DEFAULT 0,
			last_check_err VARCHAR(512) NOT NULL DEFAULT '',
			last_check_at BIGINT NOT NULL DEFAULT 0,
			created_at BIGINT NOT NULL DEFAULT 0,
			updated_at BIGINT NOT NULL DEFAULT 0,
			INDEX idx_proxy_nodes_user_id (user_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`); err != nil {
			return err
		}
		_, _ = sqlDB.ExecContext(ctx, `ALTER TABLE cookies ADD COLUMN proxy_id VARCHAR(64) NOT NULL DEFAULT ''`)
	}
	return nil
}

// Create 新增一条属于 userID 的代理节点，密码使用静态密钥加密存储。
func (p *Proxies) Create(ctx context.Context, node ProxyNode) (ProxyNode, error) {
	if p == nil || p.DB == nil {
		return ProxyNode{}, errors.New("代理池存储未初始化")
	}
	if node.UserID <= 0 {
		return ProxyNode{}, ErrInvalidUserID
	}
	node.Host = strings.TrimSpace(node.Host)
	node.Protocol = strings.ToLower(strings.TrimSpace(node.Protocol))
	if node.Protocol == "" {
		node.Protocol = "socks5"
	}
	if node.Host == "" || node.Port <= 0 || node.Port > 65535 {
		return ProxyNode{}, errors.New("代理主机或端口无效")
	}
	if strings.TrimSpace(node.ID) == "" {
		id, err := generateProxyID()
		if err != nil {
			return ProxyNode{}, fmt.Errorf("生成代理 ID 失败: %w", err)
		}
		node.ID = id
	}
	now := time.Now().UTC().Unix()
	node.CreatedAt = now
	node.UpdatedAt = now
	encPass, err := p.codec.encrypt(proxyPasswordScope, node.ID, node.Password)
	if err != nil {
		return ProxyNode{}, fmt.Errorf("加密代理密码失败: %w", err)
	}
	enabledInt := 0
	if node.Enabled {
		enabledInt = 1
	}
	_, err = p.DB.ExecContext(ctx,
		`INSERT INTO proxy_nodes (
			id, user_id, name, protocol, host, port, username, password, city, enabled,
			last_exit_ip, last_location, last_isp, last_latency_ms, last_check_ok, last_check_err, last_check_at,
			created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', '', 0, 0, '', 0, ?, ?)`,
		node.ID, node.UserID, strings.TrimSpace(node.Name), node.Protocol, node.Host, node.Port,
		strings.TrimSpace(node.Username), encPass, strings.TrimSpace(node.City), enabledInt, now, now,
	)
	if err != nil {
		return ProxyNode{}, err
	}
	return node, nil
}

// Update 修改属于 userID 的代理节点；若 Password 为 nil 则保留原加密密码。
func (p *Proxies) Update(ctx context.Context, userID int64, id string, name, protocol, host string, port int, username string, password *string, city string, enabled bool) (ProxyNode, error) {
	if p == nil || p.DB == nil {
		return ProxyNode{}, errors.New("代理池存储未初始化")
	}
	existing, err := p.GetOwned(ctx, userID, id)
	if err != nil {
		return ProxyNode{}, err
	}
	finalPass := existing.Password
	if password != nil {
		finalPass = *password
	}
	encPass, err := p.codec.encrypt(proxyPasswordScope, id, finalPass)
	if err != nil {
		return ProxyNode{}, fmt.Errorf("加密代理密码失败: %w", err)
	}
	protocol = strings.ToLower(strings.TrimSpace(protocol))
	if protocol == "" {
		protocol = "socks5"
	}
	host = strings.TrimSpace(host)
	if host == "" || port <= 0 || port > 65535 {
		return ProxyNode{}, errors.New("代理主机或端口无效")
	}
	enabledInt := 0
	if enabled {
		enabledInt = 1
	}
	now := time.Now().UTC().Unix()
	hostChanged := !strings.EqualFold(existing.Host, host) || existing.Port != port || existing.Protocol != protocol || existing.Username != strings.TrimSpace(username) || finalPass != existing.Password
	if hostChanged {
		_, err = p.DB.ExecContext(ctx,
			`UPDATE proxy_nodes SET name=?, protocol=?, host=?, port=?, username=?, password=?, city=?, enabled=?,
			 last_exit_ip='', last_location='', last_isp='', last_latency_ms=0, last_check_ok=0, last_check_err='', last_check_at=0, updated_at=?
			 WHERE id=? AND user_id=?`,
			strings.TrimSpace(name), protocol, host, port, strings.TrimSpace(username), encPass, strings.TrimSpace(city), enabledInt, now, id, userID,
		)
	} else {
		_, err = p.DB.ExecContext(ctx,
			`UPDATE proxy_nodes SET name=?, protocol=?, host=?, port=?, username=?, password=?, city=?, enabled=?, updated_at=?
			 WHERE id=? AND user_id=?`,
			strings.TrimSpace(name), protocol, host, port, strings.TrimSpace(username), encPass, strings.TrimSpace(city), enabledInt, now, id, userID,
		)
	}
	if err != nil {
		return ProxyNode{}, err
	}
	return p.GetOwned(ctx, userID, id)
}

// UpdateCheckResult 更新代理节点的测速与真实出口检测结果。
func (p *Proxies) UpdateCheckResult(ctx context.Context, id string, ok bool, latencyMS int, exitIP, location, isp, checkErr string, checkedAt int64) error {
	if p == nil || p.DB == nil {
		return errors.New("代理池存储未初始化")
	}
	okInt := 0
	if ok {
		okInt = 1
	}
	if len(checkErr) > 500 {
		checkErr = checkErr[:500]
	}
	_, err := p.DB.ExecContext(ctx,
		`UPDATE proxy_nodes SET last_check_ok=?, last_latency_ms=?, last_exit_ip=?, last_location=?, last_isp=?, last_check_err=?, last_check_at=?, updated_at=? WHERE id=?`,
		okInt, latencyMS, strings.TrimSpace(exitIP), strings.TrimSpace(location), strings.TrimSpace(isp), strings.TrimSpace(checkErr), checkedAt, checkedAt, id,
	)
	return err
}

// DeleteOwned 删除属于 userID 的代理节点；若仍有闲鱼账号绑定该节点则拒绝删除，防止账号意外失联。
func (p *Proxies) DeleteOwned(ctx context.Context, userID int64, id string) error {
	if p == nil || p.DB == nil {
		return errors.New("代理池存储未初始化")
	}
	if _, err := p.GetOwned(ctx, userID, id); err != nil {
		return err
	}
	var boundCount int
	if err := p.DB.QueryRowContext(ctx, `SELECT COUNT(1) FROM cookies WHERE proxy_id=?`, id).Scan(&boundCount); err != nil {
		return err
	}
	if boundCount > 0 {
		return fmt.Errorf("该代理节点仍绑定了 %d 个闲鱼账号，请先在账号编辑中解绑或换绑后再删除", boundCount)
	}
	_, err := p.DB.ExecContext(ctx, `DELETE FROM proxy_nodes WHERE id=? AND user_id=?`, id, userID)
	return err
}

// GetOwned 读取属于 userID 的单条代理节点（含解密后的密码，仅供服务端内部拨号使用）。
func (p *Proxies) GetOwned(ctx context.Context, userID int64, id string) (ProxyNode, error) {
	node, err := p.GetByID(ctx, id)
	if err != nil {
		return ProxyNode{}, err
	}
	if node.UserID != userID {
		return ProxyNode{}, ErrForbidden
	}
	return node, nil
}

// GetByID 按主键读取代理节点。
func (p *Proxies) GetByID(ctx context.Context, id string) (ProxyNode, error) {
	if p == nil || p.DB == nil {
		return ProxyNode{}, errors.New("代理池存储未初始化")
	}
	row := p.DB.QueryRowContext(ctx,
		`SELECT id, user_id, name, protocol, host, port, username, password, city, enabled,
		        last_exit_ip, last_location, last_isp, last_latency_ms, last_check_ok, last_check_err, last_check_at,
		        created_at, updated_at
		 FROM proxy_nodes WHERE id=?`, id)
	return p.scanRow(row)
}

// ListByUser 列出某个用户创建的全部代理节点。
func (p *Proxies) ListByUser(ctx context.Context, userID int64) ([]ProxyNode, error) {
	if p == nil || p.DB == nil {
		return nil, errors.New("代理池存储未初始化")
	}
	rows, err := p.DB.QueryContext(ctx,
		`SELECT id, user_id, name, protocol, host, port, username, password, city, enabled,
		        last_exit_ip, last_location, last_isp, last_latency_ms, last_check_ok, last_check_err, last_check_at,
		        created_at, updated_at
		 FROM proxy_nodes WHERE user_id=? ORDER BY created_at ASC, id ASC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return p.scanRows(rows)
}

// ListAll 列出系统中全部代理节点，供进程级代理路由器热加载使用。
func (p *Proxies) ListAll(ctx context.Context) ([]ProxyNode, error) {
	if p == nil || p.DB == nil {
		return nil, errors.New("代理池存储未初始化")
	}
	rows, err := p.DB.QueryContext(ctx,
		`SELECT id, user_id, name, protocol, host, port, username, password, city, enabled,
		        last_exit_ip, last_location, last_isp, last_latency_ms, last_check_ok, last_check_err, last_check_at,
		        created_at, updated_at
		 FROM proxy_nodes ORDER BY created_at ASC, id ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return p.scanRows(rows)
}

// ListAccountBindings 列出全部闲鱼账号的 proxy_id 绑定关系。
func (p *Proxies) ListAccountBindings(ctx context.Context) ([]AccountProxyBinding, error) {
	if p == nil || p.DB == nil {
		return nil, errors.New("代理池存储未初始化")
	}
	rows, err := p.DB.QueryContext(ctx,
		`SELECT id, user_id, COALESCE(nickname,''), COALESCE(remark,''), COALESCE(proxy_id,'') FROM cookies ORDER BY created_at ASC, id ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []AccountProxyBinding
	for rows.Next() {
		var item AccountProxyBinding
		if err := rows.Scan(&item.CookieID, &item.UserID, &item.Nickname, &item.Remark, &item.ProxyID); err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

// SetAccountProxy 更新属于 userID 的闲鱼账号绑定的 proxy_id（空字符串表示解绑恢复本机直连）。
func (p *Proxies) SetAccountProxy(ctx context.Context, userID int64, cookieID, proxyID string) error {
	if p == nil || p.DB == nil {
		return errors.New("代理池存储未初始化")
	}
	proxyID = strings.TrimSpace(proxyID)
	if proxyID != "" {
		if _, err := p.GetOwned(ctx, userID, proxyID); err != nil {
			return err
		}
	}
	res, err := p.DB.ExecContext(ctx,
		`UPDATE cookies SET proxy_id=?, updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=?`,
		proxyID, cookieID, userID)
	if err != nil {
		return err
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		var ownerID int64
		if qErr := p.DB.QueryRowContext(ctx, `SELECT user_id FROM cookies WHERE id=?`, cookieID).Scan(&ownerID); qErr != nil {
			if errors.Is(qErr, sql.ErrNoRows) {
				return ErrNotFound
			}
			return qErr
		}
		if ownerID != userID {
			return ErrForbidden
		}
	}
	return nil
}

// GetAccountProxyID 查询指定闲鱼账号绑定的 proxy_id。
func (p *Proxies) GetAccountProxyID(ctx context.Context, cookieID string) (string, error) {
	if p == nil || p.DB == nil {
		return "", errors.New("代理池存储未初始化")
	}
	var proxyID string
	err := p.DB.QueryRowContext(ctx, `SELECT COALESCE(proxy_id,'') FROM cookies WHERE id=?`, cookieID).Scan(&proxyID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return "", ErrNotFound
		}
		return "", err
	}
	return strings.TrimSpace(proxyID), nil
}

type rowScanner interface {
	Scan(dest ...any) error
}

func (p *Proxies) scanRow(r rowScanner) (ProxyNode, error) {
	var n ProxyNode
	var enabledInt, okInt int
	var encPass string
	err := r.Scan(
		&n.ID, &n.UserID, &n.Name, &n.Protocol, &n.Host, &n.Port, &n.Username, &encPass, &n.City, &enabledInt,
		&n.LastExitIP, &n.LastLocation, &n.LastISP, &n.LastLatencyMS, &okInt, &n.LastCheckErr, &n.LastCheckAt,
		&n.CreatedAt, &n.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return ProxyNode{}, ErrNotFound
		}
		return ProxyNode{}, err
	}
	n.Enabled = enabledInt != 0
	n.LastCheckOK = okInt != 0
	plainPass, decErr := p.codec.decrypt(proxyPasswordScope, n.ID, encPass)
	if decErr != nil {
		return ProxyNode{}, decErr
	}
	n.Password = plainPass
	return n, nil
}

func (p *Proxies) scanRows(rows *sql.Rows) ([]ProxyNode, error) {
	var out []ProxyNode
	for rows.Next() {
		n, err := p.scanRow(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, n)
	}
	return out, rows.Err()
}
