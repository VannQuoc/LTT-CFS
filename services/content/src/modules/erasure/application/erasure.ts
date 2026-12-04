export const erasureConsumer = 'content-user-erasure';
export type EraseUser = (userId: string, eventId: string) => Promise<void>;
