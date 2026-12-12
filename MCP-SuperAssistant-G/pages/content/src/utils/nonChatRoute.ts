import { isGeminiUsagePath } from './gemini-usage';

const GROK_PATH_RE = /^\/i\/grok(?:\/|$)/i;
const GITHUB_COPILOT_PATH_RE = /^\/(?:copilot|features\/copilot)(?:\/|$)/i;

function isSubdomainOrExact(hostname: string, rootDomain: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === rootDomain || lower.endsWith(`.${rootDomain}`);
}

/**
 * True when a matched host is currently on a non-AI-chat route (e.g. normal X/Twitter feed,
 * normal GitHub repository pages, or Gemini Usage), where the chat sidebar must stay hidden.
 */
export function isNonChatSidebarRoute(hostname: string, pathname: string): boolean {
  const lowerHost = hostname.toLowerCase();

  if (isSubdomainOrExact(lowerHost, 'gemini.google.com')) {
    return isGeminiUsagePath(pathname);
  }

  if (isSubdomainOrExact(lowerHost, 'x.com') || isSubdomainOrExact(lowerHost, 'twitter.com')) {
    return !GROK_PATH_RE.test(pathname);
  }

  if (lowerHost === 'copilot.github.com') {
    return false;
  }

  if (isSubdomainOrExact(lowerHost, 'github.com')) {
    return !GITHUB_COPILOT_PATH_RE.test(pathname);
  }

  return false;
}

/** True when window.location is currently on a non-AI-chat route. */
export function isNonChatSidebarLocation(): boolean {
  if (typeof window === 'undefined' || !window.location) return false;
  return isNonChatSidebarRoute(window.location.hostname, window.location.pathname);
}
