export function canMention(
  audience: 'everyone' | 'mutuals' | 'friends' | 'off',
  relationship: { sameSchool: boolean; mutuals: boolean; friends: boolean },
) {
  switch (audience) {
    case 'everyone':
      return relationship.sameSchool;
    case 'mutuals':
      return relationship.mutuals;
    case 'friends':
      return relationship.friends;
    case 'off':
      return false;
  }
}
