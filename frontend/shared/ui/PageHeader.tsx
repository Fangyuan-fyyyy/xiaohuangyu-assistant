import React from 'react';

interface PageHeaderProps {
  /** title 是页面主标题，所有内页（在线聊天除外）共用同一字号与字重。 */ title: string;
  /** description 是标题下方的副标题，说明页面用途；为空时不渲染。 */ description?: React.ReactNode;
  /** children 是标题右侧的操作区（按钮、筛选等），窄屏下换到标题下方。 */ children?: React.ReactNode;
}

// PageHeader 渲染内页统一的标题区，保证标题、副标题与操作区在所有页面风格一致。
export const PageHeader: React.FC<PageHeaderProps> = ({ title, description, children }) => (
  <header className="flex flex-col justify-between gap-4 border-b border-line/70 pb-5 lg:flex-row lg:items-end">
    <div className="min-w-0">
      <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink sm:text-[24px]">{title}</h1>
      {description && <p className="mt-1 text-[13.5px] leading-relaxed text-muted">{description}</p>}
    </div>
    {children}
  </header>
);
