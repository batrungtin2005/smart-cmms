-- Smart CMMS | Chỉ chạy trên dữ liệu demo sau seed Zentech và seed-test-users.sql.
-- Thêm 15 lịch và 10 số đo mô phỏng. Không cập nhật lịch đã có khi chạy lại.
-- Cron PM của backend sinh phiếu và chọn KTV cho các lịch đủ điều kiện.
-- Ngày đầu, các lịch 01, 02, 06, 07, 11, 12 và 14 đủ điều kiện.
DO $seed_pm$
DECLARE
    manager_id uuid;
    machine assets%ROWTYPE;
    spec record;
    kind schedule_type_enum;
    submission_id_new uuid;
    measured timestamptz := date_trunc('milliseconds', now());
    today date := (measured AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
BEGIN
    -- Dùng chung khóa với ScheduleEngine và ReadingsService.
    PERFORM pg_advisory_xact_lock(712031, 1);

    SELECT u.id INTO manager_id
    FROM users u JOIN roles r ON r.id = u.role_id
    WHERE u.username = 'qa_manager' AND u.is_active AND r.name = 'MAINTENANCE_MANAGER';
    IF manager_id IS NULL THEN
        RAISE EXCEPTION 'Thiếu qa_manager đang hoạt động. Kiểm tra devops/postman/seed-test-users.sql.';
    END IF;

    FOR spec IN
        SELECT * FROM (VALUES
            -- Theo ngày: chu kỳ và số ngày từ hôm nay đến hạn.
            ('PM-DEMO-01', 'Kiểm tra hệ thống thủy lực',   'ép thủy lực', 'HIGH',   30, -2, NULL, NULL, NULL, NULL),
            ('PM-DEMO-02', 'Thay dầu bôi trơn',            'dập',         'MEDIUM', 60,  0, NULL, NULL, NULL, NULL),
            ('PM-DEMO-03', 'Vệ sinh hệ thống làm mát',     'laser',       'MEDIUM', 15,  2, NULL, NULL, NULL, NULL),
            ('PM-DEMO-04', 'Kiểm tra dây đai truyền động', 'dập',         'LOW',    90, 14, NULL, NULL, NULL, NULL),
            ('PM-DEMO-05', 'Kiểm tra hệ thống điện',       'biến áp',     'HIGH',  180, 45, NULL, NULL, NULL, NULL),

            -- Theo giờ: chu kỳ và số giờ còn lại tính từ đồng hồ của máy.
            ('PM-DEMO-06', 'Thay dầu máy nén khí',      'nén khí',     'HIGH',    500, -10, 'OPERATING_HOURS', NULL, NULL, NULL),
            ('PM-DEMO-07', 'Kiểm tra vòng bi',          'dập',         'MEDIUM', 1000,   0, 'OPERATING_HOURS', NULL, NULL, NULL),
            ('PM-DEMO-08', 'Thay bộ lọc dầu',           'ép thủy lực', 'MEDIUM', 1500,  10, 'OPERATING_HOURS', NULL, NULL, NULL),
            ('PM-DEMO-09', 'Bảo dưỡng động cơ',         'nén khí',     'MEDIUM', 2000, 500, 'OPERATING_HOURS', NULL, NULL, NULL),
            ('PM-DEMO-10', 'Kiểm tra hộp giảm tốc',     'dập',         'LOW',    3000, 900, 'OPERATING_HOURS', NULL, NULL, NULL),

            -- Theo ngưỡng: thông số, ngưỡng >=, số đo mẫu và vị trí đo.
            ('PM-DEMO-11', 'Kiểm tra nhiệt độ động cơ',      'nén khí',     'HIGH',   NULL, NULL, 'TEMPERATURE', 80, 85,  'Vỏ động cơ'),
            ('PM-DEMO-12', 'Kiểm tra nhiệt độ vòng bi',      'dập',         'HIGH',   NULL, NULL, 'TEMPERATURE', 75, 75,  'Gối đỡ vòng bi'),
            ('PM-DEMO-13', 'Kiểm tra nhiệt độ dầu thủy lực', 'ép thủy lực', 'MEDIUM', NULL, NULL, 'TEMPERATURE', 65, 55,  'Bình dầu thủy lực'),
            ('PM-DEMO-14', 'Kiểm tra độ rung động cơ',       'nén khí',     'HIGH',   NULL, NULL, 'VIBRATION',    7, 8.5, 'Chân động cơ'),
            ('PM-DEMO-15', 'Kiểm tra độ rung trục truyền động', 'dập',      'MEDIUM', NULL, NULL, 'VIBRATION',    5, 3.2, 'Gối đỡ trục')
        ) AS samples(code, title, machine_name, priority, period, remaining, parameter, threshold, sample, location)
        ORDER BY code
    LOOP
        CONTINUE WHEN EXISTS (SELECT FROM maintenance_schedules WHERE schedule_code = spec.code);

        -- Mỗi lịch dùng một máy demo riêng, không có phiếu đang mở hoặc số đo cũ.
        SELECT a.* INTO machine
        FROM assets a
        WHERE a.is_active AND a.status = 'OPERATIONAL' AND a.asset_code ~ '^AST-[0-9]{3}$'
          AND lower(a.name) LIKE '%' || spec.machine_name || '%'
          AND (spec.parameter IS DISTINCT FROM 'OPERATING_HOURS'
               OR a.operating_hours + spec.remaining BETWEEN spec.period AND 99999999.99)
          AND NOT EXISTS (SELECT FROM maintenance_schedules s WHERE s.asset_id = a.id)
          AND NOT EXISTS (SELECT FROM asset_readings r WHERE r.asset_id = a.id)
          AND NOT EXISTS (SELECT FROM work_orders w WHERE w.asset_id = a.id
                          AND w.status NOT IN ('CLOSED', 'CANCELLED'))
        ORDER BY a.asset_code LIMIT 1 FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Không đủ máy demo phù hợp cho % (máy %).', spec.code, spec.machine_name;
        END IF;

        kind := CASE WHEN spec.parameter IS NULL THEN 'TIME_BASED'
                     WHEN spec.parameter = 'OPERATING_HOURS' THEN 'USAGE_BASED'
                     ELSE 'CONDITION_BASED' END;

        INSERT INTO maintenance_schedules (
            schedule_code, asset_id, created_by_id, title, schedule_type, priority,
            interval_days, next_due_date, interval_hours, next_due_hours,
            condition_parameter, condition_threshold, condition_operator,
            measurement_location, max_reading_age_minutes, cooldown_minutes
        ) VALUES (
            spec.code, machine.id, manager_id, spec.title, kind, spec.priority::work_order_priority_enum,
            CASE WHEN kind = 'TIME_BASED' THEN spec.period END,
            CASE WHEN kind = 'TIME_BASED' THEN today + spec.remaining END,
            CASE WHEN kind = 'USAGE_BASED' THEN spec.period END,
            CASE WHEN kind = 'USAGE_BASED' THEN machine.operating_hours + spec.remaining END,
            CASE WHEN kind = 'CONDITION_BASED' THEN spec.parameter END, spec.threshold,
            CASE WHEN kind = 'CONDITION_BASED' THEN '>=' END, spec.location,
            CASE WHEN kind = 'CONDITION_BASED' THEN 1440 END,
            CASE WHEN kind = 'CONDITION_BASED' THEN 1440 END
        );

        IF spec.parameter IS NOT NULL THEN
            INSERT INTO asset_reading_submissions (asset_id, created_by_id, measured_at, source, notes)
            VALUES (machine.id, manager_id, measured, 'SIMULATED', spec.code)
            RETURNING id INTO submission_id_new;

            INSERT INTO asset_readings (submission_id, asset_id, parameter, value, unit, measured_at)
            VALUES (submission_id_new, machine.id, spec.parameter, coalesce(spec.sample, machine.operating_hours),
                    CASE spec.parameter WHEN 'OPERATING_HOURS' THEN 'h'
                                        WHEN 'TEMPERATURE' THEN '°C'
                                        WHEN 'VIBRATION' THEN 'mm/s RMS' END, measured);
        END IF;
    END LOOP;
END
$seed_pm$;
