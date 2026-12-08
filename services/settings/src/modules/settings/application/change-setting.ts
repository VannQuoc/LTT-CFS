import { SettingsFailure } from '../domain/state.js';
import type { Override, Value } from '../domain/state.js';
import type { Definition, SettingsStore } from './ports.js';

type Mutation = (
  | { action: 'set'; value: Value; locked?: boolean | undefined }
  | { action: 'delete' }
  | { action: 'rollback'; version: number }
) & { reason?: string | undefined; confirmed?: boolean | undefined };

export class ChangeSetting {
  readonly #store: SettingsStore;
  readonly #available: ReadonlySet<string>;

  constructor(store: SettingsStore, available: ReadonlySet<string>) {
    this.#store = store;
    this.#available = available;
  }

  execute(...args: Parameters<ChangeSetting['prepare']>) {
    return this.#store.change(...this.prepare(...args));
  }

  prepare(
    definition: Definition,
    actorId: string,
    mutation: Mutation,
    expected: number,
    requestId: string,
  ): Parameters<SettingsStore['change']> {
    const reason = mutation.reason;
    if (definition.highRisk && (!reason || mutation.confirmed !== true)) {
      throw new SettingsFailure(400, 'confirmation_required');
    }
    const next =
      mutation.action === 'set'
        ? this.validateOverride(definition, {
            value: mutation.value,
            locked: mutation.locked ?? false,
          })
        : { deleted: true as const };
    return [
      definition.address,
      expected,
      { actorId, reason, requestId },
      async (historical) => {
        if (mutation.action !== 'rollback') return next;
        const previous = await historical(mutation.version);
        if (!previous) throw new SettingsFailure(404, 'version_not_found');
        return this.validateOverride(definition, previous);
      },
    ];
  }

  validateOverride(definition: Definition, override: Override): Override {
    if ('deleted' in override) return override;
    if (override.locked && !definition.lockable) {
      throw new SettingsFailure(400, 'setting_not_lockable');
    }
    const value = definition.validate(override.value);
    if (
      value === true &&
      definition.requirements.some((item) => !this.#available.has(item))
    ) {
      throw new SettingsFailure(409, 'requirements_unavailable');
    }
    return { ...override, value };
  }
}
