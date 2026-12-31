# 山时 · Mac mini Dashboard

把闲置 iPad 变成 Mac mini 的常驻状态屏。Mac 负责采集和提供网页，iPad 用 Safari 打开即可。支持横屏和竖屏，兼顾旧版 WebKit。

A self-hosted Mac mini dashboard for repurposed iPads. Runs on your local network with a Chinese interface, no account or cloud monitoring service required.

![Mac mini 状态面板，示例数据](docs/dashboard.png)

*上图使用模拟数据。芯片标签来自运行服务的 Mac，实际可用的传感器因机型而异。*

## 一屏能看到什么

- **运行状态**　CPU、GPU、内存、CPU 温度、风扇转速、上下行速率、磁盘空间和开机时长。点卡片可查看近 1 分钟、15 分钟或 1 小时的趋势，以及分核负载等详情。
- **进程排行**　分别列出 CPU 和驻留内存占用前三的进程。点开榜单可查看完整名称和 PID。
- **用电记录**　实时功率、当日均值和峰值、今日与昨日用电。点功率区查看近 7 天的记录与实际统计时长。
- **山景模式**　点右上角切换到时钟、日历、农历节气和五日天气。支持手动添加日程和本地导入 `.ics`。点底部状态栏回到 Mac 面板。

## 快速开始

准备一台 Apple 芯片的 Mac mini、Node.js 22 或更高版本、npm 和 Xcode 命令行工具。缺少编译工具时先运行 `xcode-select --install`。Mac 和 iPad 需处于同一可信局域网。

**1. 在 Mac 终端启动服务**

```sh
git clone https://github.com/lvpengfei1996ok/mac-mini-dashboard.git
cd mac-mini-dashboard
npm ci --ignore-scripts
npm run build
npm start
```

看到 `Panel listening on port 8787` 后保持终端开启。若防火墙询问，请允许 Node 接受局域网连接。

**2. 在同一项目目录另开终端配对**

```sh
npm run pair
```

用 iPad 相机扫描 Mac 上打开的二维码，在 Safari 中选择「分享 → 添加到主屏幕」。配对地址包含这台 Mac 随机生成的访问密钥，**请勿分享二维码、配对链接或终端中的私密信息**。直接访问不含密钥的地址时，新浏览器只显示山景页。

- 扫码连接失败时，可用 Mac 的局域网 IPv4 地址替代主机名，例如 `PANEL_HOST=192.168.1.10 npm run pair`，请换成自己的地址。
- 端口被占用时，可分别运行 `PORT=8877 npm start` 和 `PORT=8877 npm run pair`。下方登录服务默认用 8787。
- 如需常亮，在 iPad「设置 → 显示与亮度 → 自动锁定」选择「永不」并接通电源。面板需要留在前台。离开常驻场景时记得恢复自动锁定。

**3. 可选，让服务随 Mac 用户登录启动**

先按 Ctrl+C 停止手动启动的服务，再在固定的项目目录中运行以下命令。

```sh
sh tools/service.sh install
sh tools/service.sh status
```

服务使用当前用户的 LaunchAgent，无需 sudo。重启用 `sh tools/service.sh restart`，本次登录停用用 `sh tools/service.sh stop`。永久停用时再将 `~/Library/LaunchAgents/local.shanshi.mac-mini-dashboard.plist` 移出该目录。移动项目或更换 Node 路径后需重新安装服务。

## 兼容性与读数

| 项目 | 说明 |
| --- | --- |
| 显示端 | 原版在第一代 iPad Air、iOS 12 上使用。可在其他平板浏览器中打开。 |
| 采样 | 前台约每 5 秒更新，多台设备共用采样。进程约每 10 秒更新，磁盘每分钟更新。无人查看时仅约每 15 秒读一次功率。 |
| CPU | 总体按全部核心计算，单个进程按单核满载 100% 计算，可能超过 100%。内存榜按 RSS 排序，共享页可能重复计算。 |
| 温度与风扇 | 采集器只读。温度测点按 Mac mini M6 的 Tp0、Te0 系列选取。其他机型需核对 [采集器](tools/sensors.c)，缺失读数显示「—」。风扇读取 F0Ac，GPU 读取 IOAccelerator。 |
| 网络 | 默认统计 en0 和 en1。可用 `networksetup -listallhardwareports` 核对接口。映射不同的 Mac 需同步调整 [JS](metrics.js)、[原生采样](tools/sampler.h) 与界面标签。 |
| 功耗 | 对 SMC PSTR 系统功率积分估算，可能与插座计量有差异。未采样的时段不补算。日均值仅使用覆盖完整的日期。 |

编译后可执行 `.runtime/sensors` 核对读数。找不到 Node 开发头文件时，服务会使用独立采集器和 macOS 命令。硬件适配参考 [M6 测点记录](https://github.com/HDZucht/Mac-mini-M6-fan-control-LLM#sensors-on-the-mac-mini-m6) 与 [pwtop 的功率说明](https://pypi.org/project/pwtop/)。

## 数据与隐私

- 仅供可信局域网使用。服务监听 IPv4，通过明文 HTTP 提供页面和数据。**不要做公网端口转发**。持有密钥的设备可以查看运行数据和高占用进程。要重置配对，停止服务，将 `.runtime/panel-key` 移出项目后重启，再执行 `npm run pair`。
- 最近一小时的趋势仅保存在内存。每日用电汇总写入 `.runtime/energy.json`，保留最近 90 个有记录的日期。进程榜仅读取名称、PID、CPU 和 RSS，不保存历史。请勿上传 `.runtime/`、日志、描述文件或包含真实数据的截图。
- 日程和网页设置保存在浏览器本地。更换地址、清除网站数据或改用主屏幕入口可能导致已有日程不可见。
- 山景页通过 [Open-Meteo](https://open-meteo.com/) 查询天气和城市，会发送查询词或坐标。默认城市为上海，点天气可以更换。Mac 定位为可选功能，运行 `sh tools/build-location.sh` 后打开生成的「面板定位.app」并授权。程序将坐标取整到 0.05 度，通过 Apple 地理编码获取城市名。执行 `touch .runtime/no-location` 可停用服务对 Mac 位置的读取与刷新。

## 开发与测试

```sh
npm test
```

单元测试覆盖网络计数器、进程排序、传感器读数、跨日用电和日历逻辑。可选的端到端测试需要 Chrome、Playwright 和本机运行中的服务。

```sh
npm install --no-save --package-lock=false playwright
node tests/display.cjs
node tests/stream.cjs
```

完整界面测试依赖天气服务、可用的硬件传感器和进程读数。测试截图保存在被 Git 忽略的 `.runtime/` 下。反馈问题时请注明 macOS、芯片和浏览器版本，隐去配对凭据、进程和位置信息。

## 许可

[ISC](LICENSE)。日历导入使用 [ical.js](https://github.com/kewisch/ical.js)，农历与节气使用 [lunar-javascript](https://github.com/6tail/lunar-javascript)。第三方依赖各自保留原有许可。
