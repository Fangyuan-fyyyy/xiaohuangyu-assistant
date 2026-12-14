package proxypool

import (
	"bufio"
	"context"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// NodeConfig 是单条代理节点的运行时拨号参数。
type NodeConfig struct {
	ID       string
	Name     string
	Protocol string // "socks5" 或 "http"
	Host     string
	Port     int
	Username string
	Password string
	City     string
	Enabled  bool
}

// ParsedProxyInput 是智能解析粘贴文本后的标准化代理字段。
type ParsedProxyInput struct {
	Protocol string `json:"protocol"`
	Host     string `json:"host"`
	Port     int    `json:"port"`
	Username string `json:"username"`
	Password string `json:"password"`
}

// ParseProxyInput 支持识别标准 URL (socks5://user:pass@host:port) 及主机串 (host:port:user:pass / user:pass@host:port)。
func ParseProxyInput(raw string) (ParsedProxyInput, error) {
	s := strings.TrimSpace(raw)
	// 自动将中文全角冒号替换为英文半角冒号，防手滑粘贴报错。
	s = strings.ReplaceAll(s, "：", ":")
	if s == "" {
		return ParsedProxyInput{}, errors.New("代理地址不能为空")
	}

	if strings.Contains(s, "://") {
		u, err := url.Parse(s)
		if err != nil {
			return ParsedProxyInput{}, fmt.Errorf("代理 URL 格式错误: %w", err)
		}
		proto := strings.ToLower(strings.TrimSpace(u.Scheme))
		switch proto {
		case "socks5", "socks5h", "sk5":
			proto = "socks5"
		case "http", "https":
			proto = "http"
		default:
			return ParsedProxyInput{}, fmt.Errorf("不支持的代理协议 %q（仅支持 socks5 或 http）", u.Scheme)
		}
		host := strings.TrimSpace(u.Hostname())
		port, pErr := strconv.Atoi(u.Port())
		if host == "" || pErr != nil || port <= 0 || port > 65535 {
			return ParsedProxyInput{}, errors.New("代理 URL 缺少有效的主机或端口")
		}
		var user, pass string
		if u.User != nil {
			user = u.User.Username()
			pass, _ = u.User.Password()
		}
		return ParsedProxyInput{
			Protocol: proto,
			Host:     host,
			Port:     port,
			Username: user,
			Password: pass,
		}, nil
	}

	if atIdx := strings.LastIndex(s, "@"); atIdx > 0 {
		cred := s[:atIdx]
		hostPort := s[atIdx+1:]
		host, portStr, err := net.SplitHostPort(hostPort)
		if err != nil {
			return ParsedProxyInput{}, fmt.Errorf("解析主机端口失败: %w", err)
		}
		port, err := strconv.Atoi(portStr)
		if err != nil || port <= 0 || port > 65535 {
			return ParsedProxyInput{}, errors.New("端口号无效")
		}
		user, pass, _ := strings.Cut(cred, ":")
		return ParsedProxyInput{
			Protocol: "socks5",
			Host:     strings.TrimSpace(host),
			Port:     port,
			Username: user,
			Password: pass,
		}, nil
	}

	parts := strings.Split(s, ":")
	switch len(parts) {
	case 2:
		port, err := strconv.Atoi(strings.TrimSpace(parts[1]))
		if err != nil || port <= 0 || port > 65535 {
			return ParsedProxyInput{}, errors.New("端口号无效")
		}
		return ParsedProxyInput{
			Protocol: "socks5",
			Host:     strings.TrimSpace(parts[0]),
			Port:     port,
		}, nil
	case 4:
		port, err := strconv.Atoi(strings.TrimSpace(parts[1]))
		if err != nil || port <= 0 || port > 65535 {
			return ParsedProxyInput{}, errors.New("端口号无效")
		}
		return ParsedProxyInput{
			Protocol: "socks5",
			Host:     strings.TrimSpace(parts[0]),
			Port:     port,
			Username: strings.TrimSpace(parts[2]),
			Password: strings.TrimSpace(parts[3]),
		}, nil
	default:
		return ParsedProxyInput{}, errors.New("无法识别代理格式，支持 socks5://账号:密码@域名:端口 或 域名:端口:账号:密码")
	}
}

// DialNodeContext 通过指定代理节点建立到 targetAddr 的隧道连接（全程使用远程 DNS 解析目标域名）。
func DialNodeContext(ctx context.Context, node NodeConfig, network, targetAddr string) (net.Conn, string, error) {
	if !strings.HasPrefix(network, "tcp") {
		return nil, "", fmt.Errorf("代理仅支持 TCP 连接，收到 %s", network)
	}
	targetHost, targetPortStr, err := net.SplitHostPort(targetAddr)
	if err != nil {
		return nil, "", fmt.Errorf("无效目标地址 %q: %w", targetAddr, err)
	}
	targetPort, err := strconv.Atoi(targetPortStr)
	if err != nil || targetPort <= 0 || targetPort > 65535 {
		return nil, "", fmt.Errorf("无效目标端口 %q", targetPortStr)
	}

	resolvedServerIP, err := DefaultDoHResolver.ResolveHost(ctx, node.Host)
	if err != nil {
		return nil, "", err
	}

	proxyAddr := net.JoinHostPort(resolvedServerIP, strconv.Itoa(node.Port))
	dialer := &net.Dialer{
		Timeout:   10 * time.Second,
		KeepAlive: 30 * time.Second,
	}
	rawConn, err := dialer.DialContext(ctx, "tcp", proxyAddr)
	if err != nil {
		return nil, resolvedServerIP, fmt.Errorf("连接代理节点 %s(%s:%d) 失败: %w", node.Name, resolvedServerIP, node.Port, err)
	}

	handshakeDeadline := time.Now().Add(12 * time.Second)
	if dl, ok := ctx.Deadline(); ok && dl.Before(handshakeDeadline) {
		handshakeDeadline = dl
	}
	_ = rawConn.SetDeadline(handshakeDeadline)

	proto := strings.ToLower(strings.TrimSpace(node.Protocol))
	if proto == "http" || proto == "https" {
		tunConn, hErr := handshakeHTTPConnect(rawConn, targetHost, targetPort, node.Username, node.Password)
		if hErr != nil {
			_ = rawConn.Close()
			return nil, resolvedServerIP, hErr
		}
		_ = rawConn.SetDeadline(time.Time{})
		return tunConn, resolvedServerIP, nil
	}

	if sErr := handshakeSOCKS5(rawConn, targetHost, targetPort, node.Username, node.Password); sErr != nil {
		_ = rawConn.Close()
		return nil, resolvedServerIP, sErr
	}
	_ = rawConn.SetDeadline(time.Time{})
	return rawConn, resolvedServerIP, nil
}

func handshakeSOCKS5(conn net.Conn, targetHost string, targetPort int, username, password string) error {
	hasAuth := username != "" || password != ""
	var greet []byte
	if hasAuth {
		greet = []byte{0x05, 0x02, 0x00, 0x02}
	} else {
		greet = []byte{0x05, 0x01, 0x00}
	}
	if _, err := conn.Write(greet); err != nil {
		return fmt.Errorf("SOCKS5 握手发送失败: %w", err)
	}
	var methodResp [2]byte
	if _, err := io.ReadFull(conn, methodResp[:]); err != nil {
		return fmt.Errorf("SOCKS5 握手读取失败: %w", err)
	}
	if methodResp[0] != 0x05 {
		return fmt.Errorf("非标准 SOCKS5 响应版本: 0x%02x", methodResp[0])
	}
	switch methodResp[1] {
	case 0x00:
		// 无需认证
	case 0x02:
		if !hasAuth {
			return errors.New("SOCKS5 代理要求账号密码认证")
		}
		if len(username) > 255 || len(password) > 255 {
			return errors.New("SOCKS5 用户名或密码超过 255 字节上限")
		}
		authBuf := make([]byte, 0, 3+len(username)+len(password))
		authBuf = append(authBuf, 0x01, byte(len(username)))
		authBuf = append(authBuf, username...)
		authBuf = append(authBuf, byte(len(password)))
		authBuf = append(authBuf, password...)
		if _, err := conn.Write(authBuf); err != nil {
			return fmt.Errorf("SOCKS5 发送认证失败: %w", err)
		}
		var authResp [2]byte
		if _, err := io.ReadFull(conn, authResp[:]); err != nil {
			return fmt.Errorf("SOCKS5 读取认证结果失败: %w", err)
		}
		if authResp[1] != 0x00 {
			return errors.New("SOCKS5 账号或密码认证失败")
		}
	case 0xFF:
		return errors.New("SOCKS5 代理拒绝认证方式")
	default:
		return fmt.Errorf("SOCKS5 不支持的认证方式: 0x%02x", methodResp[1])
	}

	req := make([]byte, 0, 7+len(targetHost))
	req = append(req, 0x05, 0x01, 0x00)
	if ip := net.ParseIP(targetHost); ip != nil {
		if ip4 := ip.To4(); ip4 != nil {
			req = append(req, 0x01)
			req = append(req, ip4...)
		} else {
			req = append(req, 0x04)
			req = append(req, ip.To16()...)
		}
	} else {
		// SOCKS5h：强制将目标域名交给上海等远端代理节点解析，杜绝本地 DNS 泄露！
		if len(targetHost) > 255 {
			return errors.New("目标域名过长")
		}
		req = append(req, 0x03, byte(len(targetHost)))
		req = append(req, targetHost...)
	}
	var portBytes [2]byte
	binary.BigEndian.PutUint16(portBytes[:], uint16(targetPort))
	req = append(req, portBytes[:]...)

	if _, err := conn.Write(req); err != nil {
		return fmt.Errorf("SOCKS5 CONNECT 发送失败: %w", err)
	}

	var replyHdr [4]byte
	if _, err := io.ReadFull(conn, replyHdr[:]); err != nil {
		return fmt.Errorf("SOCKS5 CONNECT 响应读取失败: %w", err)
	}
	if replyHdr[1] != 0x00 {
		return fmt.Errorf("SOCKS5 远端连接目标失败 (code=0x%02x)", replyHdr[1])
	}

	switch replyHdr[3] {
	case 0x01:
		var skip [6]byte
		if _, err := io.ReadFull(conn, skip[:]); err != nil {
			return err
		}
	case 0x04:
		var skip [18]byte
		if _, err := io.ReadFull(conn, skip[:]); err != nil {
			return err
		}
	case 0x03:
		var dlen [1]byte
		if _, err := io.ReadFull(conn, dlen[:]); err != nil {
			return err
		}
		skip := make([]byte, int(dlen[0])+2)
		if _, err := io.ReadFull(conn, skip); err != nil {
			return err
		}
	default:
		return fmt.Errorf("SOCKS5 未知绑定地址类型: 0x%02x", replyHdr[3])
	}
	return nil
}

type bufferedConn struct {
	net.Conn
	r *bufio.Reader
}

func (b *bufferedConn) Read(p []byte) (int, error) {
	return b.r.Read(p)
}

func handshakeHTTPConnect(conn net.Conn, targetHost string, targetPort int, username, password string) (net.Conn, error) {
	authority := net.JoinHostPort(targetHost, strconv.Itoa(targetPort))
	var sb strings.Builder
	sb.WriteString("CONNECT ")
	sb.WriteString(authority)
	sb.WriteString(" HTTP/1.1\r\nHost: ")
	sb.WriteString(authority)
	sb.WriteString("\r\n")
	if username != "" || password != "" {
		token := base64.StdEncoding.EncodeToString([]byte(username + ":" + password))
		sb.WriteString("Proxy-Authorization: Basic ")
		sb.WriteString(token)
		sb.WriteString("\r\n")
	}
	sb.WriteString("Proxy-Connection: Keep-Alive\r\n\r\n")

	if _, err := io.WriteString(conn, sb.String()); err != nil {
		return nil, fmt.Errorf("HTTP 代理 CONNECT 发送失败: %w", err)
	}
	br := bufio.NewReader(conn)
	resp, err := http.ReadResponse(br, &http.Request{Method: http.MethodConnect})
	if err != nil {
		return nil, fmt.Errorf("HTTP 代理响应解析失败: %w", err)
	}
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP 代理拒绝连接: %s", resp.Status)
	}
	if br.Buffered() > 0 {
		return &bufferedConn{Conn: conn, r: br}, nil
	}
	return conn, nil
}
