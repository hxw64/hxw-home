<h1 align="center">何欣蔚的个人主页</h1>

<p align="center"><em>Chase the Zenith Light.</em></p>

<p align="center">
  就读于天津大学与香港理工大学联合培养的智能医学工程专业，关注脑机接口。<br>
  这里记录我的项目、兴趣和学习中的探索。
</p>

<p align="center">
  <a href="https://homepage.hexw.cc/"><img src="assets/readme-homepage-button.png" width="250" height="42" alt="访问主页 homepage.hexw.cc"></a>
</p>

## 逛逛网站

| 入口 | 可以做什么 |
| --- | --- |
| [关于我](https://homepage.hexw.cc/#about) | 了解我的学习经历、项目和兴趣。 |
| [留言板](https://homepage.hexw.cc/#board) | 留下一张带颜色和贴纸的留言卡，或给喜欢的留言点个赞。 |
| [数字分身](https://homepage.hexw.cc/#digital-twin) | 聊聊我的项目和学习经历。可以从「你最近在做什么项目？」开始。 |

网站支持中英双语，以及浅色、深色和跟随系统三种主题。

## 网站是怎么做的

前端使用原生 HTML、CSS 和 JavaScript，由 GitHub Pages 托管。Supabase 存储项目、兴趣、留言和反馈。发布留言、点赞和数字分身对话通过 Edge Functions 处理。数字分身通过云函数调用豆包，云端不可用时会尝试用本地预设回答。

| 路径 | 内容 |
| --- | --- |
| [`index.html`](index.html) · [`css/`](css/) · [`js/`](js/) | 页面结构、样式与交互 |
| [`supabase/`](supabase/) | 数据库脚本与 Edge Functions |
| [`tests/`](tests/) | 留言、点赞和数字分身测试 |
| [`PROCESS.md`](PROCESS.md) | 设计取舍与版本记录 |

## 本地预览

在仓库根目录启动静态服务器。使用 Python 3 时可以运行以下命令。

```sh
python -m http.server 8000 --bind 127.0.0.1
```

在浏览器打开 [http://127.0.0.1:8000](http://127.0.0.1:8000/)。留言、点赞和数字分身的云端请求会使用前端当前配置的 Supabase 项目。

## 开源协议

本站原创代码采用 [MIT License](LICENSE)。个人介绍、摄影、海报等站点内容及第三方素材的权利由各自权利人保留。
