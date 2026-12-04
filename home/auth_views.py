"""JWT login / refresh for the desktop SPA."""
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework import status
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer, TokenRefreshSerializer


class LoginAPIView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = TokenObtainPairSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {"success": False, "error": "Invalid credentials", "details": serializer.errors},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        data = serializer.validated_data
        return Response(
            {
                "success": True,
                "data": {
                    "access": data.get("access"),
                    "refresh": data.get("refresh"),
                    "username": request.data.get("username"),
                },
            },
            status=status.HTTP_200_OK,
        )


class RefreshAPIView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = TokenRefreshSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {"success": False, "error": "Invalid refresh token", "details": serializer.errors},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        return Response({"success": True, "data": serializer.validated_data}, status=status.HTTP_200_OK)
