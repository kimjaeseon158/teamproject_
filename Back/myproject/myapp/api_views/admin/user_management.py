# 관리자 사용자 정보 관리 API

from collections import Counter
from uuid import UUID

from django.core.paginator import EmptyPage, Paginator
from django.db import IntegrityError, connection, transaction
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from ...encryption.crypto import normalize_resident_number, resident_number_blind_index
from ...models import User_Login_Info
from ..shared.name_search import filter_by_name
from ...serializers import User_InfoSerializer, User_Login_InfoSerializer
from ...serializers.accounts import UserInfoListAllSerializer
from ..token import AdminJWTAuthentication


DEFAULT_USER_LIST_PAGE_SIZE = 10
MAX_USER_LIST_PAGE_SIZE = 100
MAX_BULK_USERS = 100
BULK_USER_DUPLICATE_CODES = {
    "resident_number": "DUPLICATE_RESIDENT_NUMBER",
    "user_id": "DUPLICATE_USER_ID",
    "phone_number": "DUPLICATE_PHONE_NUMBER",
}
USER_LIST_ORDERING = {
    "user_name": "user_name",
    "phone_number": "phone_number",
}
ENCRYPTED_ADDRESS_FIELDS = {"address", "address_detail"}


def _get_list_queryset(query_params):
    """Build the safe, indexed filters shared by the paginated employee list."""
    if any(
        key.split("__", 1)[0] in ENCRYPTED_ADDRESS_FIELDS
        or key.startswith("resident_number__")
        or key.startswith("resident_number_hash")
        for key in query_params
    ):
        return None, "Encrypted fields do not support partial filtering."

    queryset = User_Login_Info.objects.all()
    user_name = query_params.get("user_name", "").strip()
    phone_number = query_params.get("phone_number", "").strip()
    mobile_carrier = query_params.get("mobile_carrier", "").strip()
    user_uuid = query_params.get("user_uuid", "").strip()
    resident_number = query_params.get("resident_number", "").strip()

    if user_name:
        queryset = filter_by_name(queryset, user_name)
    if phone_number:
        queryset = queryset.filter(phone_number=phone_number)
    if mobile_carrier:
        queryset = queryset.filter(mobile_carrier__icontains=mobile_carrier)
    if user_uuid:
        try:
            UUID(user_uuid)
        except (TypeError, ValueError, AttributeError):
            return None, "user_uuid must be a valid UUID."
        queryset = queryset.filter(user_uuid=user_uuid)
    if resident_number:
        queryset = queryset.filter(
            resident_number_hash=resident_number_blind_index(resident_number)
        )

    return queryset, None


def _get_user_list_ordering(ordering):
    descending = ordering.startswith("-")
    ordering_key = ordering[1:] if descending else ordering
    ordering_field = USER_LIST_ORDERING.get(ordering_key)
    if ordering_field is None:
        return None

    return f"-{ordering_field}" if descending else ordering_field


class UserInfoListAPIView(APIView):
    authentication_classes = [AdminJWTAuthentication]

    permission_classes = [IsAuthenticated]

    def get(self, request):
        queryset, error = _get_list_queryset(request.query_params)
        if error:
            return Response({"success": False}, status=400)

        page_str = request.query_params.get("page", "1")
        page_size_str = request.query_params.get("page_size", DEFAULT_USER_LIST_PAGE_SIZE)
        ordering = request.query_params.get("ordering", "user_name")
        try:
            page_number = int(page_str)
            if page_number < 1:
                raise ValueError
            page_size = int(page_size_str)
            if not 1 <= page_size <= MAX_USER_LIST_PAGE_SIZE:
                raise ValueError
        except (TypeError, ValueError):
            return Response(
                {"success": False},
                status=400,
            )

        order_by = _get_user_list_ordering(ordering)
        if order_by is None:
            return Response(
                {"success": False},
                status=400,
            )

        queryset = queryset.order_by(order_by, "user_uuid")
        paginator = Paginator(queryset, page_size)
        try:
            page = paginator.page(page_number)
        except EmptyPage:
            return Response(
                {"success": False},
                status=400,
            )

        return Response(
            {
                "success": True,
                "users": User_InfoSerializer(page.object_list, many=True).data,
                "pagination": {
                    "page": page.number,
                    "page_size": page_size,
                    "total_count": paginator.count,
                    "total_pages": paginator.num_pages,
                },
            }
        )


class UserInfoListAllAPIView(APIView):
    authentication_classes = [AdminJWTAuthentication]
    permission_classes = [IsAuthenticated]

    def get(self, request):
        queryset, error = _get_list_queryset(request.query_params)
        if error:
            return Response({"success": False}, status=400)

        order_by = _get_user_list_ordering(request.query_params.get("ordering", "user_name"))
        if order_by is None:
            return Response({"success": False}, status=400)

        queryset = queryset.order_by(order_by, "user_uuid")
        return Response(
            {"success": True, "users": UserInfoListAllSerializer(queryset, many=True).data}
        )


class UserInfoDeleteAPIView(APIView):
    authentication_classes = [AdminJWTAuthentication]

    permission_classes = [IsAuthenticated]

    def delete(self, request):
        user_uuid = request.data.get("user_uuid")
        try:
            user_instance = User_Login_Info.objects.get(user_uuid=user_uuid)
            user_instance.delete()
            return Response({"success": True, "deleted_user_uuid": str(user_uuid)})

        except User_Login_Info.DoesNotExist:
            return Response({"success": False}, status=404)


class UserInfoUpdateAPIView(APIView):
    authentication_classes = [AdminJWTAuthentication]

    permission_classes = [IsAuthenticated]

    def patch(self, request):
        # 사용자 정보 업데이트
        user_uuid = request.data.get("user_uuid")
        try:
            user_instance = User_Login_Info.objects.get(user_uuid=user_uuid)
            serializer = User_Login_InfoSerializer(
                user_instance, data=request.data, partial=True
            )
            if serializer.is_valid():
                serializer.save()
                return Response(
                    {
                        "success": True,
                        "updated_user": User_InfoSerializer(user_instance).data,
                    }
                )
            return Response({"success": False, "errors": serializer.errors}, status=400)
        except User_Login_Info.DoesNotExist:
            return Response({"success": False}, status=404)


class UserInfoAddAPIView(APIView):
    authentication_classes = [AdminJWTAuthentication]

    permission_classes = [IsAuthenticated]

    def patch(self, request):
        # 새로운 사용자 생성
        serializer = User_Login_InfoSerializer(data=request.data)
        if serializer.is_valid():
            user = serializer.save()
            return Response(
                {"success": True, "created_user": User_InfoSerializer(user).data},
                status=201,
            )
        return Response({"success": False, "errors": serializer.errors}, status=400)


def _bulk_user_keys(row, fields):
    if not isinstance(row, dict):
        return {}

    keys = {}
    for name in BULK_USER_DUPLICATE_CODES:
        field = fields[name]
        try:
            value = field.to_internal_value(row.get(name))
        except ValidationError:
            continue
        if not value or (field.max_length is not None and len(value) > field.max_length):
            continue
        if name == "resident_number":
            value = normalize_resident_number(value)
        keys[name] = value
    return keys


def _bulk_user_integrity_code(error):
    cause = error.__cause__
    table = User_Login_Info._meta.db_table
    if getattr(cause, "pgcode", None) != "23505" or cause.diag.table_name != table:
        return None

    with connection.cursor() as cursor:
        constraints = connection.introspection.get_constraints(cursor, table)
    constraint = constraints.get(cause.diag.constraint_name)
    if constraint is None or len(constraint["columns"]) != 1:
        return None

    column = constraint["columns"][0]
    if column == "resident_number_hash":
        column = "resident_number"
    return BULK_USER_DUPLICATE_CODES.get(column)


class BulkUserInfoSerializer(User_Login_InfoSerializer):
    validate_resident_number_length = False

    def update(self, instance, validated_data):
        if validated_data:
            for field, value in validated_data.items():
                setattr(instance, field, value)
            instance.save(update_fields=validated_data.keys())
        return instance


BULK_USER_UPDATE_FIELDS = (
    "user_name", "user_id", "phone_number", "mobile_carrier", "address", "address_detail",
)


class UserInfoBulkAddAPIView(APIView):
    authentication_classes = [AdminJWTAuthentication]
    permission_classes = [IsAuthenticated]

    def post(self, request):
        rows = request.data
        if not isinstance(rows, list) or not 1 <= len(rows) <= MAX_BULK_USERS:
            return Response({"code": "INVALID_BATCH"}, status=400)

        fields = BulkUserInfoSerializer().fields
        row_keys = [_bulk_user_keys(row, fields) for row in rows]
        key_counts = Counter(key for keys in row_keys for key in keys.items())

        errors = []
        saved_count = 0
        for row_number, (row, keys) in enumerate(zip(rows, row_keys), start=1):
            codes = {
                BULK_USER_DUPLICATE_CODES[name]
                for name, value in keys.items()
                if key_counts[name, value] > 1
            }
            try:
                with transaction.atomic():
                    resident_number = keys.get("resident_number")
                    instance = None
                    if resident_number is not None:
                        instance = User_Login_Info.objects.select_for_update().filter(
                            resident_number_hash=resident_number_blind_index(resident_number)
                        ).first()

                    if instance is None:
                        serializer = BulkUserInfoSerializer(data=row)
                    else:
                        update_data = {
                            field: row[field] for field in BULK_USER_UPDATE_FIELDS if field in row
                        }
                        serializer = BulkUserInfoSerializer(instance, data=update_data, partial=True)

                    if serializer.is_valid():
                        if serializer.validated_data.get("failed_login_attempts", 0) > 20:
                            codes.add("INVALID_DATA")
                    else:
                        for field, field_errors in serializer.errors.items():
                            for error in field_errors:
                                code = None
                                if error.code == "unique":
                                    code = BULK_USER_DUPLICATE_CODES.get(field)
                                codes.add(code or "INVALID_DATA")

                    if not codes:
                        serializer.save()
                if not codes:
                    saved_count += 1
                    continue
            except IntegrityError as error:
                code = _bulk_user_integrity_code(error)
                if code is None:
                    raise
                codes.add(code)

            name = row.get("user_name") if isinstance(row, dict) else None
            errors.append(
                {
                    "row": row_number,
                    "user_name": name if isinstance(name, str) else None,
                    "codes": sorted(codes),
                }
            )

        return Response(
            {"saved_count": saved_count, "failed_count": len(errors), "errors": errors}
        )


class UserInfoFilteringAPIView(APIView):
    authentication_classes = [AdminJWTAuthentication]

    permission_classes = [IsAuthenticated]

    def get(self, request):
        filtering = request.query_params.dict()
        sorting = filtering.pop("sorting", None)
        user_name = filtering.pop("user_name", "").strip()

        sensitive_filter_keys = {
            key for key in filtering if key.split("__", 1)[0] in ENCRYPTED_ADDRESS_FIELDS
            or key.startswith("resident_number__") or key.startswith("resident_number_hash")
        }
        if sensitive_filter_keys:
            return Response(
                {"success": False},
                status=400,
            )
        sort_field = sorting.lstrip("-") if sorting else ""
        if (
            sort_field.split("__", 1)[0] in ENCRYPTED_ADDRESS_FIELDS
            or sort_field.startswith("resident_number")
        ):
            return Response(
                {"success": False},
                status=400,
            )

        filters = {}
        for key, value in filtering.items():
            if key == "resident_number":
                filters["resident_number_hash"] = resident_number_blind_index(value)
                continue
            if isinstance(value, str):
                filters[f"{key}__icontains"] = value
            elif isinstance(value, (int, float)):
                filters[f"{key}__icontains"] = str(value)
            else:
                filters[key] = value

        queryset = User_Login_Info.objects.filter(**filters)
        if user_name:
            queryset = filter_by_name(queryset, user_name)
        if sorting:
            queryset = queryset.order_by(sorting)

        result = User_InfoSerializer(queryset, many=True).data

        return Response({"success": True, "data": result})
