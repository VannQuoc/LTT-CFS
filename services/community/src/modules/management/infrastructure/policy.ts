import {
  hasPermission,
  parsePermissionString,
  toPermissionString,
} from '@ltt/contracts';
import { GroupFailure } from '../../groups/application/group-failure.js';
import {
  canGrant,
  canManageRole,
  highestPosition,
} from '../../permissions/domain/permissions.js';
import type { ManagementPolicy } from '../domain/policy.js';

export const managementPolicy: ManagementPolicy = {
  failure: (code) => new GroupFailure(code),
  hasPermission,
  parsePermissionString,
  toPermissionString,
  highestPosition,
  canGrant,
  manageableRole(actor, position) {
    if (position === 0)
      return (
        actor.isOwner || hasPermission(actor.actorPermissions, 'ADMINISTRATOR')
      );
    return canManageRole(actor, position);
  },
  outranksMember(actor, roles) {
    return actor.isOwner || actor.actorHighest > highestPosition(roles);
  },
};
