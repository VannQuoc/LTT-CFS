// D-035. Ma trận test đối chiếu các mặt nạ với registry để domain độc lập với contracts.
const VIEW_SPACE = 1n << 0n;
const MANAGE_ROLES = 1n << 16n;
const ADMINISTRATOR = 1n << 29n;
const MODERATE_PLACES = 1n << 30n;
const ALL = (1n << 31n) - 1n;
const INTERACTION = ((1n << 8n) - 1n) & ~VIEW_SPACE;
const SCHOOL_ONLY = (((1n << 8n) - 1n) << 21n) | MODERATE_PLACES;
const INHERITABLE = (7n << 8n) | (7n << 13n);

export type GroupSnapshot = {
  type: 'school' | 'grade' | 'class' | 'club' | 'custom';
  ownerUserId: string | null;
  everyone: bigint;
  member: null | {
    status: 'active' | 'banned';
    timeoutUntil: Date | null;
    roles: { id: string; position: number; permissions: bigint }[];
  };
};

type Overwrite = { allow: bigint; deny: bigint };
export type SpaceOverwrites = {
  everyone?: Overwrite;
  roles: ({ roleId: string } & Overwrite)[];
  member?: Overwrite;
};

type PermissionInput = {
  userId: string;
  group: GroupSnapshot;
  space?: SpaceOverwrites;
  ancestors: GroupSnapshot[];
  now: Date;
};

function applyOverwrite(bits: bigint, overwrite: Overwrite): bigint {
  return (bits & ~overwrite.deny) | overwrite.allow;
}

function ownPermissions(
  userId: string,
  group: GroupSnapshot,
  now: Date,
  space?: SpaceOverwrites,
): bigint {
  const { member } = group;
  if (!member || member.status === 'banned') return 0n;

  let bits = member.roles.reduce(
    (base, role) => base | role.permissions,
    group.everyone,
  );
  if (group.ownerUserId === userId || (bits & ADMINISTRATOR) !== 0n) {
    bits = ALL;
  } else if (space) {
    if (space.everyone) bits = applyOverwrite(bits, space.everyone);
    const roleIds = new Set(member.roles.map((role) => role.id));
    let allow = 0n;
    let deny = 0n;
    for (const overwrite of space.roles) {
      if (!roleIds.has(overwrite.roleId)) continue;
      allow |= overwrite.allow;
      deny |= overwrite.deny;
    }
    bits = applyOverwrite(bits, { allow, deny });
    if (space.member) bits = applyOverwrite(bits, space.member);
    if ((bits & VIEW_SPACE) === 0n) return 0n;
  }

  if (member.timeoutUntil && member.timeoutUntil > now) {
    bits &= ~INTERACTION;
  }
  return group.type === 'school' ? bits : bits & ~SCHOOL_ONLY;
}

export function computePermissions({
  userId,
  group,
  space,
  ancestors,
  now,
}: PermissionInput): bigint {
  const inherited = ancestors.reduce(
    (bits, ancestor) =>
      bits | (ownPermissions(userId, ancestor, now) & INHERITABLE),
    0n,
  );
  return ownPermissions(userId, group, now, space) | inherited;
}

export function highestPosition(
  roles: readonly { position: number }[],
): number {
  return roles.reduce((highest, role) => Math.max(highest, role.position), 0);
}

type Actor = { isOwner: boolean; actorPermissions: bigint };

export function canManageRole(
  { isOwner, actorPermissions, actorHighest }: Actor & { actorHighest: number },
  targetPosition: number,
): boolean {
  if (isOwner) return true;
  const admin = (actorPermissions & ADMINISTRATOR) !== 0n;
  if (targetPosition === 0 && !admin) return false;
  return (
    actorHighest > targetPosition &&
    (admin || (actorPermissions & MANAGE_ROLES) !== 0n)
  );
}

export function canGrant(
  { isOwner, actorPermissions }: Actor,
  permissions: bigint,
): boolean {
  return (
    isOwner ||
    (actorPermissions & ADMINISTRATOR) !== 0n ||
    (permissions & ~actorPermissions) === 0n
  );
}
