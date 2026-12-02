import { SettingsFailure } from '../domain/state.js';
import type { Override, Value } from '../domain/state.js';
import type {
  Actor,
  Authorize,
  Definition,
  Permission,
  SettingsStore,
} from './ports.js';

const permissions = {
  platform: 'PLATFORM_ADMIN',
  school: 'MANAGE_SCHOOL_SETTINGS',
  group: 'MANAGE_GROUP',
} as const satisfies Record<Definition['address']['scope'], Permission>;

type Mutation = (
  | { action: 'set'; value: Value; locked?: boolean | undefined }
  | { action: 'delete' }
  | { action: 'rollback'; version: number }
) & { reason?: string | undefined; confirmed?: boolean | undefined };

export class ChangeSetting {
  readonly #store: SettingsStore;
  readonly #authorize: Authorize;
  readonly #available: ReadonlySet<string>;

  constructor(
    store: SettingsStore,
    authorize: Authorize,
    available: ReadonlySet<string>,
  ) {
    this.#store = store;
    this.#authorize = authorize;
    this.#available = available;
  }

  async execute(
    definition: Definition,
    actor: Actor,
    mutation: Mutation,
    expected: number,
    requestId: string,
  ) {
    await this.#check(definition, actor);
    const reason = mutation.reason;
    if (definition.highRisk && (!reason || mutation.confirmed !== true)) {
      throw new SettingsFailure(400, 'confirmation_required');
    }
    const next =
      mutation.action === 'set'
        ? this.#validate(definition, {
            value: mutation.value,
            locked: mutation.locked ?? false,
          })
        : { deleted: true as const };
    return this.#store.change(
      definition.address,
      expected,
      { actorId: actor.id, reason, requestId },
      async (historical) => {
        if (mutation.action !== 'rollback') return next;
        const previous = await historical(mutation.version);
        if (!previous) throw new SettingsFailure(404, 'version_not_found');
        return this.#validate(definition, previous);
      },
    );
  }

  #validate(definition: Definition, override: Override): Override {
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

  async history(
    definition: Definition,
    actor: Actor,
    before: number,
    limit: number,
  ) {
    await this.#check(definition, actor);
    return this.#store.history(definition.address, before, limit);
  }

  async #check(definition: Definition, actor: Actor) {
    const { scope, scopeId } = definition.address;
    if (!(await this.#authorize(actor, permissions[scope], scopeId))) {
      throw new SettingsFailure(403, 'forbidden');
    }
  }
}
