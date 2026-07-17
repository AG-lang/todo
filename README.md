# Todo List · 精美待办

纯前端、无需安装依赖的待办清单。数据保存在浏览器 `localStorage`。

## 快速开始

用浏览器直接打开：

```
D:\downloads\todo-list\index.html
```

或在该目录启动本地服务：

```bash
# Python
python -m http.server 5173

# Node
npx serve .
```

然后访问 `http://localhost:5173`。

## 功能

- 添加 / 完成 / 删除待办
- 双击文字编辑（Enter 确认，Esc 取消）
- 优先级：低 / 中 / 高
- 截止日期与逾期高亮
- 筛选：全部 / 进行中 / 已完成
- 进度统计与环形进度条
- 深色 / 浅色主题切换
- 本地持久化

## 文件结构

```
todo-list/
├── index.html   # 页面结构
├── styles.css   # 样式
├── app.js       # 逻辑
└── README.md
```
