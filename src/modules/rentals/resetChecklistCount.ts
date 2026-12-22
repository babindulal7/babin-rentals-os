/**
 * The row checklist of one reset unit. `ticks` also holds category-only tasks
 * (for example "Clean sensor"), so counting `ticks` can reach the row total with
 * a row task still unticked. Only the row tasks count, for the gate and the
 * progress figures (RC-17: found in review of the Agent B commits).
 */
export function rowTickCount(ticks: readonly string[], rowTasks: readonly string[]): number {
  return rowTasks.filter((task) => ticks.includes(task)).length
}

/** Every row task is ticked. The reset task is one of them, so it is required. */
export function rowChecklistComplete(ticks: readonly string[], rowTasks: readonly string[]): boolean {
  return rowTasks.every((task) => ticks.includes(task))
}
