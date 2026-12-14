const stages = ['PENDING_CONFIRMATION', 'CONFIRMED', 'PREPARING', 'SHIPPED', 'DELIVERED'];

export function orderProgress(status: string) {
  const current = stages.indexOf(status);
  if (current < 0) return [];
  return stages.map((value, index) => ({
    status: value,
    state: index < current ? 'done' : index === current ? 'current' : 'upcoming',
  }));
}
