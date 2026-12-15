# 星际图鉴 HTTP/3

三个站点入口共用原有证书和 Nginx。浏览器通过 HTTPS 响应中的 `Alt-Svc` 发现 UDP 444，网址仍用默认 HTTPS 端口。部分网络会屏蔽 UDP 或限制端口，这时仍可走 TCP 443。UDP 443 由原有 sing-box 持有，保留旧公告的兼容性。无需调整 Linux 的 TCP 拥塞控制。

`space-atlas-http3.socket` 由 systemd 绑定端口，向低权限服务传入一个双栈 UDP socket。每条 QUIC 连接在处理 HTTP 请求前设置 BBR 标准配置。只为证书覆盖的三个图鉴主机转发 GET 和 HEAD 至 `127.0.0.1:8450`。版本、归档资源、缓存策略及云图接口沿用 Nginx。通过此服务转发的响应带有 `X-Atlas-Transport: h3-bbr`。

## 独立维护

站点发布流水线切换 `/srv/space-atlas/current`，不会替换这项系统服务。当前主机上保留运行文件、对应源码及旧公告，位于 `/opt/space-atlas/http3/`。更新服务需从本目录使用 Go 1.26.12 或兼容的新版本单独构建。更新 QUIC 依赖后，复测拥塞控制与浏览器协商。

```sh
set -eu
export CGO_ENABLED=0
go mod verify
go test ./...
go vet ./...
build=$(mktemp -d)
go build -trimpath -ldflags='-s -w' -o "$build/atlas-http3" .
dir=/opt/space-atlas/http3
install -d -m 755 "$dir/src"
install -m 644 *.go go.mod go.sum *.service *.socket *.sh alt-svc.conf "$dir/src/"
install -m 755 "$build/atlas-http3" "$dir/atlas-http3.next"
rm "$build/atlas-http3"
rmdir "$build"
mv -f "$dir/atlas-http3.next" "$dir/atlas-http3"
install -m 644 space-atlas-http3.socket space-atlas-http3.service /etc/systemd/system/
install -m 755 renew-http3.sh /etc/letsencrypt/renewal-hooks/deploy/space-atlas-http3
systemctl daemon-reload
systemctl enable --now space-atlas-http3.socket
systemctl enable space-atlas-http3.service
systemctl restart space-atlas-http3.service
systemctl is-active space-atlas-http3.service
ufw allow 444/udp comment 'Space Atlas HTTP3 BBR'
```

证书由 systemd 在服务启动时读取。Certbot 更新 space-atlas 证书时，独立的 deploy hook 重启此服务并保留 socket。原有 Nginx 与 sing-box 续期脚本各自保留。

## 公告与验收

首次切换前把原 `/etc/space-atlas/http3-alt-svc.d/atlas.conf` 备份到 `/opt/space-atlas/http3/alt-svc.original`。已存在的备份应保留。先让测试请求使用新公告，验证浏览器可协商，再将本目录的 `alt-svc.conf` 安装为上述 `atlas.conf`，执行 `nginx -t && systemctl reload nginx`。

主站在 Cloudflare 使用仅 DNS 模式。确认 HTTP/3 入口工作正常后，再更新 `atlas.icola.cc` 的两条 HTTPS 记录。保留 A 记录及现有别名。以下是 2026-12-15 发布的记录，TTL 为 300 秒。

```dns
atlas.icola.cc. 300 IN HTTPS 1 . alpn="h3" no-default-alpn port=444
atlas.icola.cc. 300 IN HTTPS 2 . alpn="h2"
```

第一条只在 UDP 444 公告 HTTP/3。第二条保留默认 HTTPS 端口 443，允许 HTTP/2 和默认的 HTTP/1.1。`space.colafun.xyz` 通过 CNAME 跟随主站。`atlas-backup.icola.cc` 保留独立的 A 记录，通过响应头发现 HTTP/3。用 `dig +noall +answer atlas.icola.cc HTTPS` 核对权威服务器和递归解析器的结果。客户端是否采用 DNS 提示，需要另看实际协商结果。

用全新浏览器直接访问首页。检查网络面板中实际资源请求的协议 h3、远端端口 444、响应标记 h3-bbr。首次文档可能走 HTTP/2。选中天卫五，检查实际贴图宽度、星历就绪、镜头到位。另检查带 Range 的贴图返回 206、三个入口的版本号一致、禁用 QUIC 时可经 HTTP/2 访问。云图接口的 HTTP 状态与数据新鲜度分别记录。

## 回退

先确认原 UDP 443 入口可用。把仅用于本次切换的优先级 1 的 HTTPS 记录恢复为 `1 . alpn="h3"`，再移除本次添加的优先级 2 的记录。恢复原公告并重载 Nginx。两处都恢复后等待至少 300 秒，让 DNS 和 Alt-Svc 缓存过期。确认访问正常后再停用独立服务与 socket、移除 UDP 444 放行。已有连接可能继续使用原公告对应的端口。

```sh
set -eu
install -m 644 /opt/space-atlas/http3/alt-svc.original /etc/space-atlas/http3-alt-svc.d/atlas.conf
nginx -t
systemctl reload nginx
```

确认已完成上述等待和验证后执行

```sh
systemctl disable --now space-atlas-http3.socket space-atlas-http3.service
ufw delete allow 444/udp
```
