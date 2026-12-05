import { Project, TimeEntry } from '../models';

/**
 * Projects visible to a member: explicit assignment + time-entry fallback.
 * When no project in the workspace uses assignments yet, falls back to all active/paused.
 */
export async function getMemberProjectFilter(
  workspaceOwnerId: string,
  memberAuth0Id: string
): Promise<Record<string, unknown>> {
  const entryProjectIds = await TimeEntry.distinct('projectId', {
    userId: memberAuth0Id,
  });

  const hasAnyAssignments = await Project.exists({
    userId: workspaceOwnerId,
    assignedMemberIds: { $exists: true, $not: { $size: 0 } },
  });

  if (!hasAnyAssignments) {
    const orConditions: Record<string, unknown>[] = [
      { status: { $in: ['ACTIVE', 'PAUSED'] } },
    ];
    if (entryProjectIds.length > 0) {
      orConditions.push({ _id: { $in: entryProjectIds } });
    }
    return {
      userId: workspaceOwnerId,
      status: { $ne: 'ARCHIVED' },
      $or: orConditions,
    };
  }

  const orConditions: Record<string, unknown>[] = [
    { assignedMemberIds: memberAuth0Id },
  ];
  if (entryProjectIds.length > 0) {
    orConditions.push({ _id: { $in: entryProjectIds } });
  }

  return {
    userId: workspaceOwnerId,
    status: { $in: ['ACTIVE', 'PAUSED'] },
    $or: orConditions,
  };
}

export async function findMemberProjects(
  workspaceOwnerId: string,
  memberAuth0Id: string
) {
  const filter = await getMemberProjectFilter(workspaceOwnerId, memberAuth0Id);
  return Project.find(filter)
    .populate('clientId', 'name company isInternal pinned')
    .sort({ updatedAt: -1 })
    .lean();
}

/** True when the member may view and manage tasks on this project. */
export async function memberHasProjectAccess(
  workspaceOwnerId: string,
  memberAuth0Id: string,
  projectId: string
): Promise<boolean> {
  const filter = await getMemberProjectFilter(workspaceOwnerId, memberAuth0Id);
  const project = await Project.findOne({ ...filter, _id: projectId }).select('_id').lean();
  return Boolean(project);
}

/** Remove dollar and pool-size billing fields before returning projects to members. */
export function stripProjectFinancials<T extends Record<string, unknown>>(project: T) {
  const {
    budget,
    agreedAmount,
    retainerHoursTotal,
    retainerHoursAdjustment,
    retainerMonthlyFee,
    retainerFeeInvoiceLabel,
    fixedPriceInvoiceLabel,
    taskRates,
    ...rest
  } = project;
  void budget;
  void agreedAmount;
  void retainerHoursTotal;
  void retainerHoursAdjustment;
  void retainerMonthlyFee;
  void retainerFeeInvoiceLabel;
  void fixedPriceInvoiceLabel;
  void taskRates;
  return rest;
}
