# 问界 M7 · 3D 车辆卡片（Home Assistant Lovelace Card）

[![HACS](https://img.shields.io/badge/HACS-Custom-41BDF5.svg?style=flat-square)](https://hacs.xyz)
![License](https://img.shields.io/github/license/lanhemeng/HA-AITO-M7?style=flat-square)
![Version](https://img.shields.io/github/v/release/lanhemeng/HA-AITO-M7?style=flat-square)

一个只保留中间车辆 3D 舞台的 Home Assistant 自定义卡片：把问界 M7 的续航、胎压、充电、空调等实体集中在一张可旋转的 3D 车辆卡片上。无实体配置时使用内置演示数据，可直接预览效果。

![预览](images/preview-main.png)

## 功能

- **3D 车辆舞台**：three.js 渲染，支持自动旋转/重置与视角切换（前 45° / 正侧 / 后 45° / 俯视 / 自由视角）
- **左上续航块**：总续航 SUM、电量续航、燃油续航与百分比进度条
- **右上信息条**：总里程、移动状态、车辆在线、最后在线时间
- **3D 投影标签**：四轮胎压、车内/设定温度、充电标签（仅充电中/充电已停止时显示）
- **标签隐藏**：右侧标签按钮可展开面板，按类型隐藏 胎压 / 充电 / 温度，选择结果自动记忆（localStorage，桌面版与移动端共用）
- **左下快捷控制**：一键备车、哨兵模式、空调开关（可调用 HA 服务）
- **实体驱动联动**：移动状态控制车灯与车轮旋转，充电状态驱动能量流动动画
- **响应式**：按卡片自身宽度（container query）自动适配，窄屏下标签自动避让
- **双卡片入口**：除桌面版外另提供 **问界 M7 · 3D 车辆卡片 移动端**（`custom:m7-car-card-mobile`），使用 512 贴图 + 几何量化/简化的轻量模型（约 4.2 MB，与桌面版 27 MB 相比体积减少约 84%），手机/平板加载更快；移动端俯视图车辆再缩小到 80%

| 正侧视角 | 演示数据 |
| --- | --- |
| ![正侧](images/preview-side.png) | ![演示](images/preview-demo.png) |

## 安装

### 方式一：HACS（推荐）

1. 打开 Home Assistant → **HACS** → 右上角 ⋮ → **自定义存储库**
2. 添加存储库地址：`https://github.com/lanhemeng/HA-AITO-M7`，类型选择 **Lovelace / 仪表盘**
3. 在 HACS 中搜索 **问界 M7 · 3D 车辆卡片**，点击 **下载**
4. 刷新浏览器（必要时重启 HA），HACS 会自动注册资源 `/hacsfiles/HA-AITO-M7/m7-card.js`
5. 编辑仪表盘 → 添加卡片 → 搜索 **问界 M7 · 3D 车辆卡片**（或 **问界 M7 · 3D 车辆卡片 移动端**）

> 安装后文件位于 `config/www/community/HA-AITO-M7/`：`m7-card.js`、`m7-card.css`、`vendor-three.js`、`AITO_M7_blue.glb`（约 27 MB）、`AITO_M7_mobile.glb`（约 4.2 MB）。
> 两个卡片共用同一个入口脚本与样式，移动端卡片会自动加载 `AITO_M7_mobile.glb`。

### 方式二：手动安装

1. 把 [dist/](dist) 目录下的文件（`m7-card.js`、`m7-card.css`、`vendor-three.js`、`AITO_M7_blue.glb`、`AITO_M7_mobile.glb`）复制到 Home Assistant 的 `config/www/m7-car-card/`
2. 设置 → 仪表盘 → 右上角 ⋮ → 资源 → 添加：`/local/m7-car-card/m7-card.js`，类型选 **JavaScript 模块**
3. 刷新后即可在卡片列表中选择本卡片

## 卡片配置

把实体 ID 换成自己的即可，未填的字段使用演示数据 / 隐藏对应交互。

```yaml
type: custom:m7-car-card          # 移动端使用 custom:m7-car-card-mobile（默认加载 AITO_M7_mobile.glb）
height: 480                     # 可选，卡片高度（px，默认 480）
base_url: /hacsfiles/HA-AITO-M7/   # 可选，资源目录（默认按脚本 URL 自动推断）
model_url: /hacsfiles/HA-AITO-M7/AITO_M7_blue.glb   # 可选，覆盖模型地址

entities:
  # 顶部信息条
  online: binary_sensor.m7_online      # on/off → 已打开 / 已断开
  moving: sensor.m7_moving             # 驻车 / 准备中 / 行驶（控制车灯与车轮）
  odo: sensor.m7_odo                   # 总里程 km
  last_seen: sensor.m7_last_seen       # ISO 时间或相对文本 → “x 小时前”
  # 续航（左上）
  range_total: sensor.m7_range_total   # SUM 总续航 km
  range_ev: sensor.m7_range_ev         # 电量续航 km
  range_fuel: sensor.m7_range_fuel     # 燃油续航 km
  battery_pct: sensor.m7_battery_pct   # 电量条百分比 0~100
  fuel_pct: sensor.m7_fuel_pct         # 燃油条百分比 0~100
  # 3D 投影标签
  cabin_temp: sensor.m7_cabin_temp     # 车内温度 °C
  tp_fl: sensor.m7_tp_fl               # 左前胎压 bar
  tp_fr: sensor.m7_tp_fr               # 右前胎压 bar
  tp_rl: sensor.m7_tp_rl               # 左后胎压 bar
  tp_rr: sensor.m7_tp_rr               # 右后胎压 bar
  # 充电（充电标签仅在 充电中 / 充电已停止 时显示）
  chg_state: sensor.m7_charger_state   # 见下方“充电状态映射”
  chg_amp: sensor.m7_chg_amp           # 充电电流 A
  chg_volt: sensor.m7_chg_volt         # 充电电压 V
  chg_kw: sensor.m7_chg_kw             # 充电功率 kW
  chg_eta: sensor.m7_chg_eta           # 剩余充电时间（分钟数值）
  # 快捷控制 / 空调
  prepare: switch.m7_prepare           # 一键备车（开关类实体）
  sentry: switch.m7_sentry             # 哨兵模式（开关类实体）
  ac_on: climate.m7                    # 空调开关（on/off、cool/heat 均视为开启）
  ac_set: number.m7_ac_set             # 空调设定温度 °C

# 可选：状态值映射（HA 原始 state → 卡片显示值）
mapping:
  moving:
    静止: 驻车
    启动: 准备中
    运行: 行驶
  chg_state:
    idle: 未充电
    charging: 充电中
    stopped: 充电已停止

# 可选：按钮点击时调用的 HA 服务；不配则仅做本地演示切换
services:
  prepare:
    domain: switch
    service: toggle
    data:
      entity_id: switch.m7_prepare
  sentry:
    domain: switch
    service: toggle
    data:
      entity_id: switch.m7_sentry
  acOn:
    domain: climate
    service: toggle
    data:
      entity_id: climate.m7
```

### 充电状态映射规则

`chg_state` 原始值按以下顺序匹配（`mapping.chg_state` 优先级最高）：

1. 含 `停止 / stop / finish / done` → **充电已停止**（标签变黄、无能量流动）
2. 含 `charg` 且不含 `not / 未 / off`，或为 `on / charging` → **充电中**（绿色 + 能量流动）
3. 其余（`off / idle / 未充电`）→ **未充电**（充电标签隐藏）

### 实体只读 / 可交互约定

- `moving` 关联了实体时，移动状态胶囊不可点击（由 HA 驱动）；未关联时可点击循环 驻车 → 准备中 → 行驶 演示动画。
- `prepare / sentry / ac_on` 按钮始终可点：点击先本地切换状态，若配置了 `services` 再调用对应 HA 服务。
- 其余实体均为只读展示。

## 资源加载说明

- 卡片入口为单文件 ES 模块 `m7-card.js`，通过 HACS 安装后资源 URL 形如 `/hacsfiles/HA-AITO-M7/m7-card.js?hacstag=...`。
- 脚本会自动从自身 URL 推断资源目录（`m7-card.css`、`vendor-three.js`、模型文件），并把入口 URL 的查询串（如 `hacstag`）附加到子资源上，升级后不会命中旧缓存。
- 桌面卡片默认加载 `AITO_M7_blue.glb`，移动端卡片默认加载 `AITO_M7_mobile.glb`；两者共用同一个入口脚本，可按需只使用其中一个模型。
- HA 以 `<script type="module">` 加载时 `document.currentScript` 为空，卡片会回退扫描 `script[src]`；也可用 `base_url` 手动指定资源目录。

## 仓库结构

```
├── hacs.json                  # HACS 清单
├── dist/
│   ├── m7-card.js             # 卡片主体（自定义元素 <m7-car-card> / <m7-car-card-mobile>）
│   ├── m7-card.css            # 卡片样式（注入 shadow root）
│   ├── vendor-three.js        # three.js + GLTFLoader + OrbitControls + RoomEnvironment
│   ├── AITO_M7_blue.glb       # 桌面版车辆 3D 模型（约 27 MB）
│   └── AITO_M7_mobile.glb     # 移动端轻量模型（约 4.2 MB）
├── images/                    # README 截图
└── .github/workflows/validate.yml
```

## 常见问题

- **模型加载失败**：确认 `AITO_M7_blue.glb`（桌面版）或 `AITO_M7_mobile.glb`（移动端）与 `m7-card.js` 在同一目录，或通过 `model_url` 指定可访问的地址。
- **样式未生效**：确认 `m7-card.css` 与 `m7-card.js` 在同一目录。
- **升级后仍是旧界面**：清除浏览器缓存或重新加载资源（卡片子资源已自动携带入口的 `hacstag` 参数）。

## License

[MIT](LICENSE)
