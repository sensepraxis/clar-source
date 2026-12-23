/** 会话失效错误 —— 由 api 拦截器抛出，页面据此跳登录页。 */
export class SessionExpiredError extends Error {
  constructor(message = "登录已失效，请重新登录") {
    super(message);
    this.name = "SessionExpiredError";
  }
}
