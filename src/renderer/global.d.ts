import type { AgentApi } from '../preload/index'

declare global {
  interface Window {
    agent: AgentApi
  }
}

export {}
