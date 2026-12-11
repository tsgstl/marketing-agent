import fs from 'node:fs'
import path from 'node:path'
import type { Config } from '../shared/types'

export function defaultConfig(): Config {
  return {
    llmModel: 'boli-reasoner',
    apiKey: '',
    baseUrl: 'http://127.0.0.1:9000/v1',
    providers: {
      boli: {
        baseUrl: 'http://127.0.0.1:9000/v1',
        models: ['boli-reasoner', 'boli-vision', 'boli-video']
      },
      deepseek: {
        baseUrl: 'https://api.deepseek.com/v1',
        models: ['deepseek-chat', 'deepseek-reasoner']
      },
      custom: { baseUrl: '', models: [] }
    },
    gateway: { port: 4317, lanEnabled: true },
    hardware: { cameraEnabled: true, microphoneEnabled: true }
  }
}

export class ConfigStore {
  private config: Config
  private readonly filePath: string

  constructor(root: string) {
    this.filePath = path.join(root, 'config.json')
    this.config = this.load()
  }

  private load(): Config {
    if (!fs.existsSync(this.filePath)) {
      const value = defaultConfig()
      fs.writeFileSync(this.filePath, JSON.stringify(value, null, 2), 'utf8')
      return value
    }
    const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<Config>
    const base = defaultConfig()
    return {
      ...base,
      ...parsed,
      providers: { ...base.providers, ...(parsed.providers ?? {}) },
      gateway: { ...base.gateway, ...(parsed.gateway ?? {}) },
      hardware: { ...base.hardware, ...(parsed.hardware ?? {}) }
    }
  }

  get(): Config {
    return structuredClone(this.config)
  }

  save(patch: Partial<Config>): Config {
    this.config = {
      ...this.config,
      ...patch,
      providers: { ...this.config.providers, ...(patch.providers ?? {}) },
      gateway: { ...this.config.gateway, ...(patch.gateway ?? {}) },
      hardware: { ...this.config.hardware, ...(patch.hardware ?? {}) }
    }
    fs.writeFileSync(this.filePath, JSON.stringify(this.config, null, 2), 'utf8')
    return this.get()
  }
}
