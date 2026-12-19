import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/testing.dart';
import 'package:smart_cmms_mobile/app.dart';
import 'package:smart_cmms_mobile/core/network/api_client.dart';
import 'package:smart_cmms_mobile/features/auth/data/auth_remote_data_source.dart';
import 'package:smart_cmms_mobile/features/auth/data/auth_repository_impl.dart';
import 'package:smart_cmms_mobile/features/auth/domain/auth_repository.dart';
import 'package:smart_cmms_mobile/features/auth/domain/auth_user.dart';
import 'package:smart_cmms_mobile/features/auth/presentation/login_screen.dart';
import 'package:smart_cmms_mobile/features/home/presentation/technician_home_page.dart';

import 'support/asset_fixtures.dart';
import 'support/auth_fixtures.dart';
import 'support/widget_evidence.dart';
import 'support/work_order_fixtures.dart';

class _RecordingAuth extends FakeAuthRepository {
  final submissions = <({String username, String password})>[];

  @override
  Future<AuthUser> signIn(String username, String password) {
    submissions.add((username: username, password: password));
    return super.signIn(username, password);
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(prepareWidgetEvidence);
  late _RecordingAuth repository;
  final username = find.byKey(const ValueKey('username'));
  final password = find.byKey(const ValueKey('password'));
  final button = find.widgetWithText(ElevatedButton, 'ĐĂNG NHẬP');

  setUp(() => repository = _RecordingAuth());

  Future<void> open(WidgetTester tester, {AuthRepository? auth}) async {
    await tester.pumpWidget(RepaintBoundary(
      key: widgetEvidenceKey,
      child: SmartCmmsApp(
        authRepository: auth ?? repository,
        assetRepository: FakeAssetRepository(),
        workOrderRepository: FakeWorkOrderRepository(),
      ),
    ));
    await tester.pumpAndSettle();
  }

  Future<void> fill(WidgetTester tester,
      {String user = 'tech', String secret = 'Password@123'}) async {
    await tester.enterText(username, user);
    await tester.enterText(password, secret);
  }

  Future<void> submit(WidgetTester tester, {bool settle = true}) async {
    await tester.ensureVisible(button);
    await tester.pumpAndSettle();
    await tester.tap(button);
    if (settle) {
      await tester.pumpAndSettle();
    } else {
      await tester.pump();
    }
  }

  TextField input(WidgetTester tester, Finder field) =>
      tester.widget<TextField>(
          find.descendant(of: field, matching: find.byType(TextField)));

  testWidgets('Whitespace-only username is rejected with a valid password',
      (tester) async {
    await open(tester);
    await fill(tester, user: '   ');
    await submit(tester);
    expect(find.text('Vui lòng nhập tên đăng nhập hoặc email'), findsOneWidget);
    expect(find.text('Vui lòng nhập mật khẩu'), findsNothing);
    expect(repository.submissions, isEmpty);
  });

  testWidgets('A missing password is rejected independently of the username',
      (tester) async {
    await open(tester);
    await fill(tester, secret: '');
    await submit(tester);
    expect(find.text('Vui lòng nhập mật khẩu'), findsOneWidget);
    expect(find.text('Vui lòng nhập tên đăng nhập hoặc email'), findsNothing);
    expect(repository.submissions, isEmpty);
  });

  testWidgets('A six-character password reaches authentication',
      (tester) async {
    await open(tester);
    await fill(tester, secret: '123456');
    await submit(tester);
    expect(repository.submissions.single.password, '123456');
    expect(find.byType(TechnicianHomePage), findsOneWidget);
  });

  for (final user in ['  tech  ', '  tech@example.com  ']) {
    testWidgets('Trims identifier but preserves password whitespace: $user',
        (tester) async {
      await open(tester);
      await fill(tester, user: user, secret: '  Password@123  ');
      await submit(tester);
      expect(repository.submissions.single,
          (username: user.trim(), password: '  Password@123  '));
      expect(find.byType(TechnicianHomePage), findsOneWidget);
    });
  }

  testWidgets('Keyboard Done validates an incomplete form without a request',
      (tester) async {
    await open(tester);
    await fill(tester, user: '');
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pumpAndSettle();
    expect(find.text('Vui lòng nhập tên đăng nhập hoặc email'), findsOneWidget);
    expect(repository.submissions, isEmpty);
  });

  testWidgets(
      'Keyboard Done submits a valid form and opens the technician home',
      (tester) async {
    await open(tester);
    await fill(tester);
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pumpAndSettle();
    expect(repository.submissions, hasLength(1));
    expect(find.byType(LoginScreen), findsNothing);
    expect(find.text(technician.email), findsOneWidget);
  });

  testWidgets('Password visibility can toggle twice without losing input',
      (tester) async {
    await open(tester);
    await fill(tester);
    expect(input(tester, password).obscureText, isTrue);
    await tester.tap(find.byTooltip('Hiện mật khẩu'));
    await tester.pumpAndSettle();
    expect(input(tester, password).obscureText, isFalse);
    expect(input(tester, password).controller!.text, 'Password@123');
    await tester.tap(find.byTooltip('Ẩn mật khẩu'));
    await tester.pumpAndSettle();
    expect(input(tester, password).obscureText, isTrue);
    expect(input(tester, password).controller!.text, 'Password@123');
    expect(repository.submissions, isEmpty);
  });

  testWidgets(
      'Pending login locks inputs and visibility, then unlocks on failure',
      (tester) async {
    final response = Completer<AuthUser>();
    repository.pendingSignIn = response.future;
    await open(tester);
    await fill(tester);
    await submit(tester, settle: false);
    expect(input(tester, username).enabled, isFalse);
    expect(input(tester, password).enabled, isFalse);
    expect(
        tester
            .widget<IconButton>(find.byWidgetPredicate((widget) =>
                widget is IconButton && widget.tooltip == 'Hiện mật khẩu'))
            .onPressed,
        isNull);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    response
        .completeError(const ApiException('Máy chủ tạm bận.', statusCode: 503));
    await tester.pumpAndSettle();
    expect(input(tester, username).enabled, isTrue);
    expect(input(tester, password).enabled, isTrue);
    expect(input(tester, password).controller!.text, 'Password@123');
    expect(find.byType(CircularProgressIndicator), findsNothing);
    expect(find.text('Máy chủ tạm bận.'), findsOneWidget);
  });

  final errors = <String, ApiException>{
    'validation': const ApiException('Thông tin đăng nhập không hợp lệ.',
        statusCode: 400),
    'permission': const ApiException('Tài khoản không có quyền truy cập.',
        statusCode: 403),
    'rate limit': const ApiException('Thử lại sau ít phút.', statusCode: 429),
    'server':
        const ApiException('Dịch vụ tạm thời gián đoạn.', statusCode: 503),
    'connection': const ApiException('Không kết nối được máy chủ.',
        isConnectionFailure: true),
  };
  for (final entry in errors.entries) {
    testWidgets('Shows ${entry.key} error while retaining the form for retry',
        (tester) async {
      repository.signInError = entry.value;
      await open(tester);
      await fill(tester);
      await submit(tester);
      expect(find.text(entry.value.message), findsOneWidget);
      expect(find.byType(TechnicianHomePage), findsNothing);
      expect(input(tester, username).controller!.text, 'tech');
      expect(input(tester, password).controller!.text, 'Password@123');
      expect(tester.widget<ElevatedButton>(button).onPressed, isNotNull);
    });
  }

  for (final field in ['username', 'password']) {
    testWidgets('Editing $field clears the previous authentication error',
        (tester) async {
      repository.signInError =
          const ApiException('Sai thông tin đăng nhập.', statusCode: 401);
      await open(tester);
      await fill(tester);
      await submit(tester);
      expect(find.byKey(const ValueKey('auth_error')), findsOneWidget);
      await tester.enterText(find.byKey(ValueKey(field)), 'corrected-value');
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('auth_error')), findsNothing);
      expect(repository.submissions, hasLength(1));
    });
  }

  testWidgets('Retry after rejection reuses the entered form and can succeed',
      (tester) async {
    repository.signInError =
        const ApiException('Sai mật khẩu.', statusCode: 401);
    await open(tester);
    await fill(tester);
    await submit(tester);
    repository.signInError = null;
    await submit(tester);
    expect(repository.submissions, hasLength(2));
    expect(repository.submissions.first, repository.submissions.last);
    expect(find.byType(TechnicianHomePage), findsOneWidget);
  });

  testWidgets('Unexpected storage errors show a safe message without internals',
      (tester) async {
    repository.signInError = StateError('PRIVATE_PLATFORM_STORAGE_ERROR');
    await open(tester);
    await fill(tester);
    await submit(tester);
    expect(
        find.text('Không thể lưu phiên đăng nhập an toàn. Vui lòng thử lại.'),
        findsOneWidget);
    expect(find.textContaining('PRIVATE_PLATFORM_STORAGE_ERROR'), findsNothing);
    expect(find.byType(TechnicianHomePage), findsNothing);
  });

  testWidgets(
      'WAREHOUSE_KEEPER login response cannot open technician-only home',
      (tester) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final tokens = MemoryTokenStore();
    final api = ApiClient(
        baseUrl: Uri.parse('http://mobile.test/api/v1/'),
        client: MockClient((request) async {
          expect(request.method, 'POST');
          expect(request.url.path, '/api/v1/auth/login');
          return success({
            'accessToken': 'test-token',
            'tokenType': 'Bearer',
            'user': userJson(role: 'WAREHOUSE_KEEPER')
          });
        }));
    addTearDown(api.close);
    await open(tester,
        auth: AuthRepositoryImpl(
            remote: AuthRemoteDataSource(api), tokens: tokens));
    await fill(tester, user: 'warehouse.user');
    await submit(tester);
    expect(
        find.text(
            'Ứng dụng này dành cho tài khoản kỹ thuật viên đang hoạt động.'),
        findsOneWidget);
    expect(tokens.token, isNull);
    expect(find.byType(TechnicianHomePage), findsNothing);
    await captureWidgetEvidence(tester, 'login-role-rejected');
  });

  testWidgets(
      'Small screen and large text keep validation and submit reachable',
      (tester) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1;
    tester.platformDispatcher.textScaleFactorTestValue = 1.5;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await open(tester);
    await submit(tester);
    expect(find.text('Vui lòng nhập tên đăng nhập hoặc email'), findsOneWidget);
    expect(find.text('Vui lòng nhập mật khẩu'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await captureWidgetEvidence(tester, 'login-validation-large-text');
    await fill(tester);
    await submit(tester);
    expect(find.byType(TechnicianHomePage), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
