import { ApiPatch } from "../../../services/api/requestJson";
import { ERROR_MESSAGES, getErrorMessage } from "../../../constants/errorMessages";

const PASSWORD_CHANGE_ERROR_MESSAGES = {
  "Enter your current password, new password, and password confirmation.":
    ERROR_MESSAGES.passwordChange.requiredFields,
  "The current password is incorrect.":
    ERROR_MESSAGES.passwordChange.incorrectCurrentPassword,
  "The new password and confirmation do not match.":
    ERROR_MESSAGES.passwordChange.confirmationMismatch,
  "The new password must differ from the current password.":
    ERROR_MESSAGES.passwordChange.sameAsCurrent,
};

const getPasswordChangeErrorMessage = (error) => {
  const serverMessage = error?.data?.message || error?.message;

  return (
    PASSWORD_CHANGE_ERROR_MESSAGES[serverMessage] ||
    getErrorMessage(error, ERROR_MESSAGES.passwordChange.failed)
  );
};

export async function changeUserPassword(
  { currentPassword, newPassword, newPasswordConfirm },
  { toast } = {}
) {
  try {
    const data = await ApiPatch(
      "/api/user-password-change/",
      {
        current_password: currentPassword,
        new_password: newPassword,
        new_password_confirm: newPasswordConfirm,
      },
      { toast }
    );

    return {
      success: true,
      data,
    };
  } catch (error) {
    return {
      success: false,
      message: getPasswordChangeErrorMessage(error),
    };
  }
}
