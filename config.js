// 设定库手机版的设置。注册完微软应用后，把 client id 填进 clientId。
export const CONFIG = {
  // GitHub 私人仓库（放设定库数据和字体），手机上第一次要填令牌
  githubRepo: 'Quenvala/qj-lib-data',
  githubFont: '字体/FZXiJLK.TTF',
  // 微软 Entra「应用注册」给的「应用程序(客户端) ID」
  clientId: '',
  // 个人微软账号用 consumers；OneDrive 是工作/学校账号就改成 common
  authority: 'https://login.microsoftonline.com/consumers',
  // 设定库在 OneDrive 里的位置（本机 D:\ONEDRIVE 就是 OneDrive 根目录）
  libPath: 'Documents/Claude Code/像素武侠/设定库',
  // 金陵字体，登录后从 OneDrive 读一次、存在手机里
  fontPath: 'Documents/Claude Code/像素武侠/素材/字体/FZXiJLK.TTF',
}
