from rest_framework.response import Response
from rest_framework.views import exception_handler
from rest_framework import status


def api_success(data=None, message='Success', code='ok', status_code=status.HTTP_200_OK):
    return Response(
        {
            'success': True,
            'code': code,
            'message': message,
            'errors': None,
            'data': data if data is not None else {},
        },
        status=status_code,
    )


def api_error(message='Error', code='error', errors=None, status_code=status.HTTP_400_BAD_REQUEST):
    return Response(
        {
            'success': False,
            'code': code,
            'message': message,
            'errors': errors,
            'data': None,
        },
        status=status_code,
    )


def custom_exception_handler(exc, context):
    response = exception_handler(exc, context)
    if response is None:
        return None

    if response.status_code == status.HTTP_400_BAD_REQUEST:
        code = 'invalid'
        message = 'Validation failed'
    elif response.status_code == status.HTTP_401_UNAUTHORIZED:
        code = 'unauthorized'
        message = 'Authentication credentials were not provided or are invalid'
    elif response.status_code == status.HTTP_403_FORBIDDEN:
        code = 'forbidden'
        message = 'Permission denied'
    elif response.status_code == status.HTTP_404_NOT_FOUND:
        code = 'not_found'
        message = 'Not found'
    else:
        code = 'error'
        message = 'Error'

    response.data = {
        'success': False,
        'code': code,
        'message': message,
        'errors': response.data,
        'data': None,
    }
    return response
