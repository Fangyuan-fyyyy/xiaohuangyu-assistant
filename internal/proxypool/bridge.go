package proxypool

import (
	"context"
	"encoding/binary"
	"io"
	"net"
	"strconv"
	"sync"
	"time"
)

// LoopbackBridge 在 127.0.0.1 随机端口开启一个免密 SOCKS5 入口，供本地 Chromium 进程安全走带认证的上游代理（失败立即硬熔断）。
type LoopbackBridge struct {
	ln       net.Listener
	addr     string
	nodeFunc func() (NodeConfig, bool)
	closeOne sync.Once
	wg       sync.WaitGroup
}

func startLoopbackBridge(nodeFunc func() (NodeConfig, bool)) (*LoopbackBridge, error) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}
	b := &LoopbackBridge{
		ln:       ln,
		addr:     "socks5://" + ln.Addr().String(),
		nodeFunc: nodeFunc,
	}
	b.wg.Add(1)
	go b.acceptLoop()
	return b, nil
}

// URL 返回形如 socks5://127.0.0.1:xxxxx 的本地无密代理地址。
func (b *LoopbackBridge) URL() string {
	if b == nil {
		return ""
	}
	return b.addr
}

// Close 停止本地监听连接。
func (b *LoopbackBridge) Close() {
	if b == nil {
		return
	}
	b.closeOne.Do(func() {
		_ = b.ln.Close()
	})
}

func (b *LoopbackBridge) acceptLoop() {
	defer b.wg.Done()
	for {
		conn, err := b.ln.Accept()
		if err != nil {
			return
		}
		go b.handleClient(conn)
	}
}

func (b *LoopbackBridge) handleClient(client net.Conn) {
	defer client.Close()
	_ = client.SetDeadline(time.Now().Add(15 * time.Second))

	var hdr [2]byte
	if _, err := io.ReadFull(client, hdr[:]); err != nil || hdr[0] != 0x05 {
		return
	}
	methods := make([]byte, int(hdr[1]))
	if _, err := io.ReadFull(client, methods); err != nil {
		return
	}
	// 回复无需认证 0x00
	if _, err := client.Write([]byte{0x05, 0x00}); err != nil {
		return
	}

	var reqHdr [4]byte
	if _, err := io.ReadFull(client, reqHdr[:]); err != nil {
		return
	}
	if reqHdr[0] != 0x05 || reqHdr[1] != 0x01 {
		_, _ = client.Write([]byte{0x05, 0x07, 0x00, 0x01, 0, 0, 0, 0, 0, 0})
		return
	}

	var targetHost string
	switch reqHdr[3] {
	case 0x01:
		var ip4 [4]byte
		if _, err := io.ReadFull(client, ip4[:]); err != nil {
			return
		}
		targetHost = net.IP(ip4[:]).String()
	case 0x04:
		var ip6 [16]byte
		if _, err := io.ReadFull(client, ip6[:]); err != nil {
			return
		}
		targetHost = net.IP(ip6[:]).String()
	case 0x03:
		var dlen [1]byte
		if _, err := io.ReadFull(client, dlen[:]); err != nil {
			return
		}
		domain := make([]byte, int(dlen[0]))
		if _, err := io.ReadFull(client, domain); err != nil {
			return
		}
		targetHost = string(domain)
	default:
		_, _ = client.Write([]byte{0x05, 0x08, 0x00, 0x01, 0, 0, 0, 0, 0, 0})
		return
	}

	var portBuf [2]byte
	if _, err := io.ReadFull(client, portBuf[:]); err != nil {
		return
	}
	targetPort := int(binary.BigEndian.Uint16(portBuf[:]))

	node, ok := b.nodeFunc()
	if !ok || !node.Enabled {
		// 硬熔断：节点被禁用或删除时立即拒绝浏览器请求，绝不直连！
		_, _ = client.Write([]byte{0x05, 0x02, 0x00, 0x01, 0, 0, 0, 0, 0, 0})
		return
	}

	dialCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	upstream, _, err := DialNodeContext(dialCtx, node, "tcp", net.JoinHostPort(targetHost, strconv.Itoa(targetPort)))
	cancel()
	if err != nil {
		_, _ = client.Write([]byte{0x05, 0x04, 0x00, 0x01, 0, 0, 0, 0, 0, 0})
		return
	}
	defer upstream.Close()

	if _, err := client.Write([]byte{0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0}); err != nil {
		return
	}
	_ = client.SetDeadline(time.Time{})

	done := make(chan struct{}, 2)
	go func() {
		_, _ = io.Copy(upstream, client)
		done <- struct{}{}
	}()
	go func() {
		_, _ = io.Copy(client, upstream)
		done <- struct{}{}
	}()
	<-done
}
