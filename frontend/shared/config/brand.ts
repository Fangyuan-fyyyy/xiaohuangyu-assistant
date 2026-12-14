/** 品牌与发布仓库统一配置（后续改 GitHub 用户名或 Pro 联系方式只需改这 1 个文件）。 */
export const BRAND_CONFIG = {
  appName: '小皇鱼助手',
  /** GitHub 公开仓库（格式：用户名/仓库名），用于自动检查 Releases 新版本。 */
  githubRepo: 'Fangyuan-fyyyy/xiaohuangyu-assistant',
  get releasesUrl(): string {
    return `https://github.com/${this.githubRepo}/releases/latest`;
  },
  get latestReleaseApiUrl(): string {
    return `https://api.github.com/repos/${this.githubRepo}/releases/latest`;
  },
} as const;
