import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isSharedLogo, type LogoPreferences } from '../../src/utils/deviceLogo.js';

export class LogoStore {
  private readonly path: string;
  private values: LogoPreferences = {};
  private unreadable = false;

  constructor(directory: string) {
    this.path = join(directory, '.device-logos.json');
    if (!existsSync(this.path)) return;
    try {
      const parsed = JSON.parse(readFileSync(this.path, 'utf8'));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
      for (const [key, value] of Object.entries(parsed)) {
        if ((key === 'default' || key.startsWith('freebox:logo:')) && isSharedLogo(value)) {
          this.values[key] = value;
        }
      }
    } catch {
      this.unreadable = true;
      console.warn('Impossible de lire les préférences de logos.');
    }
  }

  get preferences() { return this.values; }

  save(key: string, choice: string) {
    if (this.unreadable) throw new Error('Logo preferences unavailable');
    const reset = choice === 'inherit' && key !== 'default';
    if ((key !== 'default' && !key.startsWith('freebox:logo:')) || (!reset && !isSharedLogo(choice))) {
      throw new Error('Invalid logo preference');
    }
    const next = { ...this.values };
    if (reset) delete next[key];
    else next[key] = choice;
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path + '.tmp', JSON.stringify(next), { mode: 0o600 });
    renameSync(this.path + '.tmp', this.path);
    this.values = next;
    return next;
  }
}
