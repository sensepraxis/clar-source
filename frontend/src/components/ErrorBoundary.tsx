/**
 * 顶层错误边界 —— 兜住渲染期异常。
 *
 * 没有它时，React 会在异常后卸载整棵树，页面变成一片空白，
 * 用户只看到「白屏」而看不到任何原因。这里把异常信息显式呈现出来，
 * 同时保留「重试」与「回到产品首页」两个出口。
 */
import { Component, type ErrorInfo, type ReactNode } from "react";

import { Button } from "@/components/ui/button";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
  info: string | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, info: null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // eslint-disable-next-line no-console
    console.error("[澄源] 渲染异常：", error, info.componentStack);
    this.setState({ info: info.componentStack ?? null });
  }

  handleReset = () => {
    this.setState({ error: null, info: null });
  };

  render() {
    const { error, info } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6">
        <div className="w-full max-w-2xl rounded-2xl border bg-card p-7 shadow-xl">
          <h1 className="text-[18px] font-semibold text-foreground">
            页面渲染出现异常
          </h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
            这是前端运行时错误，与数据本身无关。可以先重试；若持续出现，请把下面的错误信息反馈给技术支持。
          </p>

          <pre className="mt-4 max-h-64 overflow-auto rounded-lg border bg-muted p-3.5 font-mono text-[12px] leading-relaxed text-status-danger">
            {error.message}
          </pre>

          {info ? (
            <pre className="mt-2 max-h-40 overflow-auto rounded-lg border bg-muted p-3.5 font-mono text-[11px] leading-relaxed text-muted-foreground">
              {info.trim()}
            </pre>
          ) : null}

          <div className="mt-5 flex flex-wrap gap-2">
            <Button onClick={this.handleReset}>重试</Button>
            <Button
              variant="outline"
              onClick={() => {
                window.location.href = "/";
              }}
            >
              回到产品首页
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                window.location.reload();
              }}
            >
              刷新页面
            </Button>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
