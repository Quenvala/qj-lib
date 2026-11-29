// 各个同步方式共用的两种错误
export class NeedLogin extends Error { constructor(m = '要先登录') { super(m); this.name = 'NeedLogin' } }
// 写的时候文件已经被别处改过（etag 对不上）
export class StaleWrite extends Error { constructor(m = '文件刚被别处改过') { super(m); this.name = 'StaleWrite' } }
