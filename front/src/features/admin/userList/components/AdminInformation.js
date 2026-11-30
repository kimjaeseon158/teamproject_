import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalFooter,
  ModalBody,
  ModalCloseButton,
  FormControl,
  FormLabel,
  FormErrorMessage,
  Input,
  Select,
  Button,
  VStack,
  HStack,
} from "@chakra-ui/react";

import { CARRIER_OPTIONS } from "../constants/carrierConstants";
import { useAdminInformationLogic } from "../hook/useAdminInformationLogic";

const AdminInformation = ({ person, onClose, onSave, toast }) => {
  const {
    formData,
    setFormData,
    errors,
    handleChange,
    handleSubmit,
  } = useAdminInformationLogic(person, onClose, onSave, toast);

  const openAddressSearch = () => {
    if (!window.daum) {
      toast?.({
        title: "주소 검색 사용 불가",
        description: "주소 검색 스크립트가 로드되지 않았습니다.",
        status: "error",
        duration: 2500,
        isClosable: true,
      });
      return;
    }

    new window.daum.Postcode({
      oncomplete: (data) => {
        setFormData((current) => ({
          ...current,
          address: data.roadAddress || data.jibunAddress,
        }));
      },
    }).open();
  };

  return (
    <Modal isOpen={!!person} onClose={onClose} isCentered size="lg" closeOnOverlayClick={false} closeOnEsc={false}>
      <ModalOverlay />
      <ModalContent borderRadius="lg" p={5}>
        <ModalHeader fontSize="xl" fontWeight="bold" color="teal.500">
          정보 수정
        </ModalHeader>
        <ModalCloseButton />

        <form onSubmit={handleSubmit}>
          <ModalBody>
            <VStack spacing={4} align="stretch">
              <FormControl isRequired isInvalid={Boolean(errors.user_name)}>
                <FormLabel>이름</FormLabel>
                <Input
                  name="user_name"
                  value={formData.user_name || ""}
                  onChange={handleChange}
                  placeholder="이름 입력"
                />
                <FormErrorMessage>{errors.user_name}</FormErrorMessage>
              </FormControl>

              <FormControl isRequired isInvalid={Boolean(errors.resident_number)}>
                <FormLabel>주민등록번호</FormLabel>
                <Input
                  name="resident_number"
                  value={formData.resident_number || ""}
                  onChange={handleChange}
                  placeholder="000000-0000000"
                />
                <FormErrorMessage>{errors.resident_number}</FormErrorMessage>
              </FormControl>

              <FormControl isRequired isInvalid={Boolean(errors.address)}>
                <FormLabel>주소</FormLabel>
                <Button size="sm" mb={2} type="button" onClick={openAddressSearch}>
                  주소 검색
                </Button>
                <Input
                  name="address"
                  value={formData.address || ""}
                  isReadOnly
                  placeholder="도로명 주소"
                />
                <FormErrorMessage>{errors.address}</FormErrorMessage>
              </FormControl>

              <FormControl>
                <FormLabel>상세주소</FormLabel>
                <Input
                  name="address_detail"
                  value={formData.address_detail || ""}
                  onChange={handleChange}
                  placeholder="동·호수 등 상세주소"
                />
              </FormControl>

              <FormControl isRequired isInvalid={Boolean(errors.mobile_carrier || errors.phone_number)}>
                <FormLabel>전화번호</FormLabel>
                <HStack spacing={2}>
                  <Select
                    name="mobile_carrier"
                    value={formData.mobile_carrier || ""}
                    onChange={handleChange}
                    w={{ base: "132px", sm: "144px" }}
                    minW={{ base: "132px", sm: "144px" }}
                    flexShrink={0}
                    fontSize="sm"
                  >
                    <option value="">통신사 선택</option>
                    {CARRIER_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </Select>
                  <Input
                    name="phone_number"
                    value={formData.phone_number || ""}
                    onChange={handleChange}
                    placeholder="010-1234-5678"
                  />
                </HStack>
                <FormErrorMessage>{errors.mobile_carrier || errors.phone_number}</FormErrorMessage>
              </FormControl>
            </VStack>
          </ModalBody>

          <ModalFooter>
            <HStack spacing={2} w="full">
              <Button type="submit" colorScheme="teal" w="full">
                저장
              </Button>
              <Button variant="ghost" w="full" onClick={onClose}>
                취소
              </Button>
            </HStack>
          </ModalFooter>
        </form>
      </ModalContent>
    </Modal>
  );
};

export default AdminInformation;
