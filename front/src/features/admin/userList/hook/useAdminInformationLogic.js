import { useState, useEffect } from "react";
import {
  formatPhoneNumber,
  formatResidentNumber,
  getFormattedCaretPosition,
  validateEmployeeForm,
} from "../utils/format";

export function useAdminInformationLogic(person, onClose, onSave, toast) {
  const [errors, setErrors] = useState({});
  const [formData, setFormData] = useState({
    ...person,
    phone_number: person?.phone_number || "010-",
  });

  const notify = (options) => {
    toast?.({
      duration: 2500,
      isClosable: true,
      ...options,
    });
  };

  useEffect(() => {
    setFormData({
      ...person,
      phone_number: person?.phone_number || "010-",
    });
    setErrors({});
  }, [person]);

  const preserveFormattedCaret = (input, rawValue, formattedValue) => {
    const selectionStart = input.selectionStart;
    if (selectionStart === null) return;

    const digitCountBeforeCaret = rawValue.slice(0, selectionStart).replace(/\D/g, "").length;
    const nextCaret = getFormattedCaretPosition(formattedValue, digitCountBeforeCaret);

    requestAnimationFrame(() => {
      if (document.activeElement === input) {
        input.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  const handleChange = (e) => {
    const input = e.currentTarget;
    const { name, value } = input;
    setErrors((current) => {
      if (!current[name]) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });

    if (name === "resident_number") {
      const formattedValue = formatResidentNumber(value);
      setFormData((prev) => ({
        ...prev,
        resident_number: formattedValue,
      }));
      preserveFormattedCaret(input, value, formattedValue);
      return;
    }

    if (name === "phone_number") {
      let numeric = value.replace(/[^0-9]/g, "");
      if (!numeric.startsWith("010")) {
        numeric = "010";
      }
      const formattedValue = formatPhoneNumber(numeric);
      setFormData((prev) => ({
        ...prev,
        phone_number: formattedValue,
      }));
      preserveFormattedCaret(input, value, formattedValue);
      return;
    }

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const validationErrors = validateEmployeeForm(formData);
    if (Object.keys(validationErrors).length) {
      setErrors(validationErrors);
      notify({
        title: "입력 정보를 확인해 주세요.",
        description: Object.values(validationErrors)[0],
        status: "warning",
      });
      return;
    }

    const saved = await onSave(formData);
    if (saved !== false) onClose();
  };

  return {
    formData,
    setFormData,
    errors,
    handleChange,
    handleSubmit,
  };
}
