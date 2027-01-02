export const NIAT_REGISTRATION_FEE_INR = 100;
export const MAX_NIAT_TEAM_PARTICIPANTS = 4;

export function niatRegistrationAmountPaise(participantCount) {
  if (
    !Number.isInteger(participantCount) ||
    participantCount < 1 ||
    participantCount > MAX_NIAT_TEAM_PARTICIPANTS
  ) {
    throw new RangeError(
      `Participant count must be between 1 and ${MAX_NIAT_TEAM_PARTICIPANTS}.`,
    );
  }

  return participantCount * NIAT_REGISTRATION_FEE_INR * 100;
}
