import { Badge, Box, Button, Divider, Flex, FormControl, FormErrorMessage, FormLabel, Grid, GridItem, HStack, Icon, Input, Text, VStack, useToast } from "@chakra-ui/react";
import { useEffect, useRef, useState } from "react";
import sanitizeNoticeHtml from "../../features/board/notices/utils/sanitizeNoticeHtml";
import { prepareNoticeContent, referencedImageOrders } from "../../features/board/notices/utils/noticeImages";
import { useNavigate, useParams } from "react-router-dom";
import { FiEdit3, FiUser } from "react-icons/fi";

import BoardPageTitle from "../../features/board/components/BoardPageTitle";
import BoardLayout from "../../features/board/layout/BoardLayout";
import { createNotice, deleteNoticeImage, fetchNotice, updateNotice } from "../../features/board/notices/api/boardNotices";
import { useUser } from "../../features/auth/userContext";
import NoticeRichTextEditor, { NOTICE_CONTENT_LIMIT } from "../../features/board/notices/components/NoticeRichTextEditor";

const MAX_NOTICE_IMAGES = 5;
const MAX_NOTICE_IMAGE_SIZE = 5 * 1024 * 1024;

const detectImageFormat = async (file) => {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { type: "image/jpeg", extension: "jpg" };
  }
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, index) => bytes[index] === value)) {
    return { type: "image/png", extension: "png" };
  }
  if (
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    return { type: "image/webp", extension: "webp" };
  }
  return null;
};

const normalizeImageFile = async (file) => {
  const format = await detectImageFormat(file);
  if (!format) return null;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(bitmap, 0, 0);
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, format.type, format.type === "image/png" ? undefined : 0.92)
    );
    if (!blob) return null;
    const baseName = file.name.replace(/\.[^.]+$/, "") || "notice-image";
    return new File([blob], `${baseName}.${format.extension}`, {
      type: format.type,
      lastModified: file.lastModified,
    });
  } catch {
    return null;
  } finally {
    bitmap?.close?.();
  }
};

export default function BoardNoticeFormPage() {
  const { noticeUuid } = useParams();
  const editing = Boolean(noticeUuid);
  const navigate = useNavigate();
  const toast = useToast();
  const { loginType, userName } = useUser();
  const [values, setValues] = useState({ title: "", content: "" });
  const [contentMeta, setContentMeta] = useState({ isEmpty: true, textLength: 0 });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [existingImages, setExistingImages] = useState([]);
  const [newImages, setNewImages] = useState([]);
  const newImagesRef = useRef([]);

  useEffect(() => {
    newImagesRef.current = newImages;
  }, [newImages]);

  useEffect(() => () => {
    newImagesRef.current.forEach(({ previewUrl }) => URL.revokeObjectURL(previewUrl));
  }, []);

  useEffect(() => {
    if (!editing || !loginType) return;
    let active = true;
    setLoading(true);
    fetchNotice({ loginType, noticeUuid }, { toast })
      .then((notice) => {
        if (!active) return;
        setValues({ title: notice.title, content: sanitizeNoticeHtml(notice.content, notice.images) });
        setExistingImages(notice.images || []);
        const text = new DOMParser().parseFromString(notice.content || "", "text/html").body.textContent || "";
        setContentMeta({ isEmpty: !text.trim() && !sanitizeNoticeHtml(notice.content, notice.images).includes("<img"), textLength: text.length });
      })
      .catch((error) => {
        toast({ title: "공지사항을 불러오지 못했습니다.", description: error.message, status: "error" });
        if (error.status === 404) navigate("/note", { replace: true });
      })
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [editing, loginType, navigate, noticeUuid, toast]);

  const changeValue = (key) => (event) => {
    setValues((current) => ({ ...current, [key]: event.target.value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };
  const changeContent = ({ html, isEmpty, textLength }) => {
    setValues((current) => ({ ...current, content: html }));
    setContentMeta({ isEmpty, textLength });
    setErrors((current) => ({ ...current, content: undefined }));
    const imageRefs = referencedImageOrders(html);
    setNewImages((current) => current.filter((image) => {
      const retained = imageRefs.has(image.noticeRef);
      if (!retained) URL.revokeObjectURL(image.previewUrl);
      return retained;
    }));
  };

  const addContentImages = async (files) => {
    const availableCount = Math.max(0, MAX_NOTICE_IMAGES - existingImages.length - newImages.length);
    const sizeValidFiles = files.filter((file) => {
      if (file.size > MAX_NOTICE_IMAGE_SIZE) {
        toast({ title: "이미지 용량이 너무 큽니다.", description: "이미지는 한 장당 5MB 이하로 등록해주세요.", status: "warning" });
        return false;
      }
      return true;
    });
    const normalizedFiles = await Promise.all(sizeValidFiles.map(normalizeImageFile));
    const invalidFormatCount = normalizedFiles.filter((file) => !file).length;
    if (invalidFormatCount) {
      toast({ title: "지원하지 않는 이미지 형식입니다.", description: "실제 JPG, PNG, WebP 이미지 파일만 등록할 수 있습니다.", status: "warning" });
    }
    const validFiles = normalizedFiles
      .filter(Boolean)
      .filter((file) => {
        if (file.size <= MAX_NOTICE_IMAGE_SIZE) return true;
        toast({ title: "변환된 이미지 용량이 너무 큽니다.", description: "이미지는 한 장당 5MB 이하로 등록해주세요.", status: "warning" });
        return false;
      })
      .slice(0, availableCount);

    if (files.length > availableCount) {
      toast({ title: "이미지는 최대 5장까지 등록할 수 있습니다.", status: "warning" });
    }

    const added = validFiles.map((file, index) => {
      const noticeRef = `new:${Date.now()}:${newImages.length + index}`;
      return { file, noticeRef, previewUrl: URL.createObjectURL(file) };
    });
    setNewImages((current) => [...current, ...added]);
    return added.map(({ noticeRef, previewUrl, file }) => ({ imageRef: noticeRef, src: previewUrl, alt: file.name }));
  };

  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (!values.title.trim()) nextErrors.title = "제목을 입력해주세요.";
    if (contentMeta.isEmpty) nextErrors.content = "본문을 입력해주세요.";
    else if (contentMeta.textLength > NOTICE_CONTENT_LIMIT) nextErrors.content = `본문은 ${NOTICE_CONTENT_LIMIT.toLocaleString()}자 이내로 입력해주세요.`;
    if (Object.keys(nextErrors).length) return setErrors(nextErrors);

    setSaving(true);
    try {
      const imageRefs = referencedImageOrders(values.content);
      const referencedNewImages = newImages.filter(({ noticeRef }) => imageRefs.has(noticeRef));
      const removedExistingImages = existingImages.filter(
        (image) => !imageRefs.has(`order:${image.display_order}`)
      );
      const savedContent = prepareNoticeContent(values.content, existingImages, referencedNewImages);
      const payload = new FormData();
      payload.append("title", values.title.trim());
      payload.append("content", savedContent);
      referencedNewImages.forEach(({ file }) => payload.append("images", file));
      const notice = editing
        ? await updateNotice({ loginType, noticeUuid, values: payload }, { toast })
        : await createNotice({ loginType, values: payload }, { toast });
      if (editing && removedExistingImages.length) {
        await Promise.all(removedExistingImages.map((image) =>
          deleteNoticeImage({ loginType, noticeUuid, imageUuid: image.image_uuid }, { toast })
        ));
      }
      toast({ title: editing ? "공지사항이 수정되었습니다." : "공지사항이 등록되었습니다.", status: "success" });
      navigate(notice?.notice_uuid ? `/note/notices/${notice.notice_uuid}` : "/note", { replace: true });
    } catch (error) {
      if (error.status === 400 && error.data) {
        setErrors({
          title: Array.isArray(error.data.title) ? error.data.title[0] : error.data.title,
          content: Array.isArray(error.data.content) ? error.data.content[0] : error.data.content,
        });
      }
      toast({ title: editing ? "수정에 실패했습니다." : "등록에 실패했습니다.", description: error.message, status: "error" });
    } finally { setSaving(false); }
  };

  return <BoardLayout activeSection="notice">
    <Box as="form" onSubmit={submit} maxW="1200px" mx="auto">
      <Grid templateColumns={{ base: "1fr", lg: "minmax(0, 3fr) minmax(280px, 1fr)" }} gap={5} alignItems="start">
        <GridItem bg="white" borderWidth="1px" borderRadius="xl" boxShadow="sm" overflow="hidden">
          <Flex px={{ base: 5, md: 7 }} py={5} align="center" gap={3} borderBottomWidth="1px">
            <Flex w="44px" h="44px" bg="blue.50" color="blue.500" borderRadius="lg" align="center" justify="center">
              <Icon as={FiEdit3} boxSize={5} />
            </Flex>
            <BoardPageTitle title={editing ? "공지사항 수정" : "새 공지 작성"} />
          </Flex>

          <VStack p={{ base: 5, md: 7 }} spacing={6} align="stretch">
            <FormControl isInvalid={Boolean(errors.title)} isRequired>
              <HStack justify="space-between" mb={2} align="center">
                <FormLabel m={0}>제목</FormLabel>
                <Text fontSize="xs" color={values.title.length >= 90 ? "orange.500" : "gray.400"}>{values.title.length} / 100</Text>
              </HStack>
              <Input value={values.title} onChange={changeValue("title")} maxLength={100} isDisabled={loading} placeholder="공지 제목을 입력하세요" size="lg" bg="gray.50" _focus={{ bg: "white", borderColor: "blue.400", boxShadow: "0 0 0 1px var(--chakra-colors-blue-400)" }} />
              <FormErrorMessage>{errors.title}</FormErrorMessage>
            </FormControl>

            <FormControl isInvalid={Boolean(errors.content)} isRequired>
              <FormLabel>내용</FormLabel>
              <NoticeRichTextEditor content={values.content} onChange={changeContent} onAddImages={addContentImages} disabled={loading || saving} isInvalid={Boolean(errors.content)} />
              <FormErrorMessage>{errors.content}</FormErrorMessage>
            </FormControl>
          </VStack>
        </GridItem>

        <GridItem><VStack spacing={4} align="stretch">
          <SideCard icon={FiUser} title="작성자" color="blue.500">
            <HStack justify="space-between"><Text color="gray.500" fontSize="sm">이름</Text><Text fontWeight="700" fontSize="sm">{userName || "-"}</Text></HStack>
            <HStack justify="space-between"><Text color="gray.500" fontSize="sm">권한</Text><Badge colorScheme={loginType === "admin" ? "blue" : "teal"}>{loginType === "admin" ? "관리자" : "사용자"}</Badge></HStack>
          </SideCard>

        </VStack></GridItem>
      </Grid>

      <Flex mt={5} bg="white" borderWidth="1px" borderRadius="xl" boxShadow="sm" p={4} justify="flex-end" gap={3} position="sticky" bottom={3} zIndex={2}>
        <Button variant="outline" minW="110px" onClick={() => navigate(-1)}>취소</Button>
        <Button type="submit" colorScheme="blue" minW="140px" isLoading={saving || loading}>{editing ? "수정 완료" : "공지 등록"}</Button>
      </Flex>
    </Box>
  </BoardLayout>;
}

function SideCard({ icon, title, color, children }) {
  return <Box bg="white" borderWidth="1px" borderRadius="xl" boxShadow="sm" p={5}>
    <HStack color={color} fontWeight="800" mb={4}><Icon as={icon} /><Text>{title}</Text></HStack>
    <Divider mb={4} />
    <VStack align="stretch" spacing={3}>{children}</VStack>
  </Box>;
}
