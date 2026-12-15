
import Attendance from "../models/Attendance.js";
import AttendanceSetting from "../models/AttendanceSetting.js";
import User from "../models/User.js";
import Notification from "../models/Notification.js";

const TIME_ZONE = "Asia/Ho_Chi_Minh";

const STAFF_ROLES = ["employee", "accountant"];

// =====================================================
// LẤY NGÀY GIỜ VIỆT NAM
// =====================================================

const getVietnamDateTime = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());

  const values = {};

  for (const part of parts) {
    if (part.type !== "literal") {
      values[part.type] = part.value;
    }
  }

  return {
    date: `${values.year}-${values.month}-${values.day}`,
    time: `${values.hour}:${values.minute}`,
    timestamp: new Date(),
  };
};

// =====================================================
// CHUYỂN HH:mm THÀNH PHÚT
// =====================================================

const toMinutes = (time) => {
  if (
    typeof time !== "string" ||
    !/^\d{2}:\d{2}$/.test(time)
  ) {
    return null;
  }

  const [hour, minute] = time.split(":").map(Number);

  if (hour > 23 || minute > 59) {
    return null;
  }

  return hour * 60 + minute;
};

const OVERTIME_GRACE_MINUTES = 5;

// Chuyển ngày + giờ Việt Nam thành Date UTC chính xác.
// Việt Nam sử dụng UTC+7.
const vietnamDateTimeToDate = (date, time) => {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("Ngày không hợp lệ.");
  }

  const minutes = toMinutes(time);

  if (minutes === null) {
    throw new Error("Giờ không hợp lệ.");
  }

  const [year, month, day] = date.split("-").map(Number);
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;

  return new Date(
    Date.UTC(year, month - 1, day, hour - 7, minute)
  );
};

const getOvertimeGraceEnd = (date, endTime) => {
  const endAt = vietnamDateTimeToDate(date, endTime);

  return new Date(
    endAt.getTime() + OVERTIME_GRACE_MINUTES * 60 * 1000
  );
};

// =====================================================
// TÍNH ĐI MUỘN
// =====================================================

const calculateLate = (checkIn, startTime) => {
  const actual = toMinutes(checkIn);
  const expected = toMinutes(startTime);

  if (actual === null || expected === null) {
    return 0;
  }

  return Math.max(0, actual - expected);
};

// =====================================================
// TÍNH VỀ SỚM
// =====================================================

const calculateEarlyLeave = (checkOut, endTime) => {
  const actual = toMinutes(checkOut);
  const expected = toMinutes(endTime);

  if (actual === null || expected === null) {
    return 0;
  }

  return Math.max(0, expected - actual);
};

// =====================================================
// LẤY LỊCH LÀM VIỆC HIỆN TẠI
// =====================================================


const DEFAULT_WEEKLY_SCHEDULE = [
  { dayOfWeek: 1, enabled: true, startTime: "09:30", endTime: "17:30" },
  { dayOfWeek: 2, enabled: true, startTime: "09:30", endTime: "17:30" },
  { dayOfWeek: 3, enabled: true, startTime: "09:30", endTime: "17:30" },
  { dayOfWeek: 4, enabled: true, startTime: "09:30", endTime: "17:30" },
  { dayOfWeek: 5, enabled: true, startTime: "09:30", endTime: "17:30" },
  { dayOfWeek: 6, enabled: true, startTime: "09:30", endTime: "12:30" },
  { dayOfWeek: 7, enabled: true, startTime: "09:30", endTime: "12:30" },
];

const DEFAULT_SCHEDULE = {
  startTime: "09:30",
  endTime: "17:30",
};

const getSchedule = async (date = getVietnamDateTime().date) => {
  let setting = await AttendanceSetting.findOne({ key: "workSchedule" });

  if (!setting) {
    setting = await AttendanceSetting.findOneAndUpdate(
      { key: "workSchedule" },
      {
        $setOnInsert: {
          key: "workSchedule",
          ...DEFAULT_SCHEDULE,
          weeklySchedule: DEFAULT_WEEKLY_SCHEDULE,
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  }

  // Nếu dữ liệu cũ chưa có lịch theo tuần, khởi tạo lịch mặc định.
  let weeklySchedule = setting.weeklySchedule?.length
    ? setting.weeklySchedule
    : DEFAULT_WEEKLY_SCHEDULE;

  if (!setting.weeklySchedule?.length) {
    setting.weeklySchedule = DEFAULT_WEEKLY_SCHEDULE;
    await setting.save();
  }

  // Tính thứ theo ngày Việt Nam, tránh lệch múi giờ máy chủ.
  const [year, month, day] = date.split("-").map(Number);
  const utcDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const dayOfWeek = utcDay === 0 ? 7 : utcDay;

  const daySchedule = weeklySchedule.find(
    (item) => Number(item.dayOfWeek) === dayOfWeek
  );

  if (!daySchedule || !daySchedule.enabled) {
    return {
      ...DEFAULT_SCHEDULE,
      enabled: false,
      dayOfWeek,
      isWorkingDay: false,
    };
  }

  return {
    startTime: daySchedule.startTime,
    endTime: daySchedule.endTime,
    enabled: true,
    dayOfWeek,
    isWorkingDay: true,
  };
};


// =====================================================
// KIỂM TRA THÁNG
// =====================================================

const validMonth = (month) =>
  /^\d{4}-(0[1-9]|1[0-2])$/.test(month || "");

// =====================================================
// LƯU THÔNG TIN NHÂN VIÊN VÀO BẢN GHI
// =====================================================

const employeeSnapshot = (user) => ({
  employeeId: user._id,
  employeeCode: user.employeeCode || "",
  employeeName: user.name || "",
  department: user.department || "",
});

// =====================================================
// KIỂM TRA NHÂN VIÊN VÀ KẾ TOÁN CÓ ĐƯỢC CHẤM CÔNG
// =====================================================

const ensureEmployeeCanAttend = (user, res) => {
  const role = String(user?.role || "")
    .trim()
    .toLowerCase();

  if (!user || !STAFF_ROLES.includes(role)) {
    res.status(403).json({
      success: false,
      message:
        "Chỉ nhân viên và kế toán mới được sử dụng chức năng chấm công.",
    });

    return false;
  }

  if (user.isActive === false || user.status === "resigned") {
    res.status(403).json({
      success: false,
      message:
        "Tài khoản không hoạt động. Vui lòng liên hệ quản lý.",
    });

    return false;
  }

  return true;
};

// =====================================================
// 1. NHÂN VIÊN VÀ KẾ TOÁN LẤY DỮ LIỆU CHẤM CÔNG
// GET /api/attendance/me
// =====================================================

export const getMyAttendance = async (req, res) => {
  try {
    if (!ensureEmployeeCanAttend(req.user, res)) return;

    const currentDate = getVietnamDateTime().date;

    const selectedMonth =
      req.query.month || currentDate.slice(0, 7);

    if (!validMonth(selectedMonth)) {
      return res.status(400).json({
        success: false,
        message: "Tháng chấm công không hợp lệ.",
      });
    }

    const [schedule, records, todayRecord] = await Promise.all([
      getSchedule(currentDate),

      Attendance.find({
        employeeId: req.user._id,
        date: {
          $regex: `^${selectedMonth}`,
        },
      }).sort({ date: -1 }),

      Attendance.findOne({
        employeeId: req.user._id,
        date: currentDate,
      }),
    ]);

    return res.status(200).json({
      success: true,
      schedule,
      todayRecord,
      records,
    });
  } catch (error) {
    console.error("Get my attendance error:", error);

    return res.status(500).json({
      success: false,
      message: "Không thể tải dữ liệu chấm công.",
    });
  }
};

// =====================================================
// 2. NHÂN VIÊN VÀ KẾ TOÁN CHẤM CÔNG VÀO
// POST /api/attendance/check-in
// =====================================================


export const checkIn = async (req, res) => {
  try {
    if (!ensureEmployeeCanAttend(req.user, res)) return;

    const now = getVietnamDateTime();
    const schedule = await getSchedule(now.date);

    if (!schedule.isWorkingDay) {
      return res.status(400).json({
        success: false,
        message: "Hôm nay không nằm trong lịch làm việc.",
      });
    }

    let record = await Attendance.findOne({
      employeeId: req.user._id,
      date: now.date,
    });

    if (record?.checkIn) {
      return res.status(409).json({
        success: false,
        message: "Bạn đã chấm công vào hôm nay.",
      });
    }

    const lateMinutes = calculateLate(
      now.time,
      schedule.startTime
    );

    // Tính thời điểm kết thúc 5 phút chờ sau giờ làm.
    const overtimeGraceEndsAt = getOvertimeGraceEnd(
      now.date,
      schedule.endTime
    );

    if (record) {
      // Cập nhật bản ghi đã tồn tại nhưng chưa chấm công vào.
      record.checkIn = now.time;
      record.checkInAt = now.timestamp;
      record.lateMinutes = lateMinutes;
      record.earlyLeaveMinutes = 0;

      // Lưu lịch làm việc tại thời điểm chấm công.
      record.scheduledStartTime = schedule.startTime;
      record.scheduledEndTime = schedule.endTime;

      // Khởi tạo trạng thái tăng ca.
      record.overtimeGraceEndsAt = overtimeGraceEndsAt;
      record.overtimeStatus = "not_started";
      record.overtimeStartedAt = null;
      record.overtimeEndedAt = null;
      record.overtimeMinutes = 0;
      record.checkoutType = null;

      Object.assign(record, employeeSnapshot(req.user));

      await record.save();
    } else {
      // Tạo bản ghi chấm công mới.
      record = await Attendance.create({
        ...employeeSnapshot(req.user),

        date: now.date,

        checkIn: now.time,
        checkInAt: now.timestamp,

        scheduledStartTime: schedule.startTime,
        scheduledEndTime: schedule.endTime,

        lateMinutes,
        earlyLeaveMinutes: 0,

        // Thông tin thời gian chờ tăng ca.
        overtimeGraceEndsAt,
        overtimeStatus: "not_started",
        overtimeStartedAt: null,
        overtimeEndedAt: null,
        overtimeMinutes: 0,

        checkoutType: null,
      });
    }

    return res.status(201).json({
      success: true,
      message:
        lateMinutes > 0
          ? `Chấm công vào thành công. Bạn đi muộn ${lateMinutes} phút.`
          : "Chấm công vào thành công.",

      record,
    });
  } catch (error) {
    console.error("Check in error:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Bạn đã chấm công hôm nay.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Không thể chấm công vào.",
    });
  }
};


// =====================================================
// 3. NHÂN VIÊN VÀ KẾ TOÁN CHẤM CÔNG RA
// PATCH /api/attendance/check-out
// =====================================================

export const checkOut = async (req, res) => {
  try {
    if (!ensureEmployeeCanAttend(req.user, res)) return;

    const now = getVietnamDateTime();

    const record = await Attendance.findOne({
      employeeId: req.user._id,
      date: now.date,
    });

    if (!record || !record.checkIn) {
      return res.status(400).json({
        success: false,
        message: "Bạn chưa chấm công vào hôm nay.",
      });
    }

    if (record.checkOut) {
      return res.status(409).json({
        success: false,
        message: "Bạn đã kết thúc chấm công hôm nay.",
      });
    }

    // Nếu đã bắt đầu tăng ca, phải dùng chức năng kết thúc tăng ca.
    if (record.overtimeStatus === "active") {
      return res.status(409).json({
        success: false,
        message: "Bạn đang trong thời gian tăng ca. Vui lòng chọn Kết thúc tăng ca.",
      });
    }

    const scheduledEndTime =
      record.scheduledEndTime ||
      (await getSchedule(now.date)).endTime;

    const scheduledEndAt = vietnamDateTimeToDate(
      record.date,
      scheduledEndTime
    );

    // Từ đúng giờ kết thúc ca trở đi, không cho chấm công ra thông thường.
    // Nhân viên phải bắt đầu tăng ca trong 5 phút chờ.
    if (now.timestamp.getTime() >= scheduledEndAt.getTime()) {
      return res.status(403).json({
        success: false,
        message:
          "Đã đến giờ kết thúc ca. Bạn không thể chấm công ra thông thường. Vui lòng chọn Bắt đầu tăng ca trong 5 phút chờ.",
      });
    }

    const earlyLeaveMinutes = calculateEarlyLeave(
      now.time,
      scheduledEndTime
    );

    // Cập nhật có điều kiện để tránh hai thao tác chấm công cùng lúc.
    const updatedRecord = await Attendance.findOneAndUpdate(
      {
        _id: record._id,
        checkOut: "",
        overtimeStatus: "not_started",
      },
      {
        $set: {
          checkOut: now.time,
          checkOutAt: now.timestamp,
          earlyLeaveMinutes,
          checkoutType: "manual",
        },
      },
      { new: true }
    );

    if (!updatedRecord) {
      return res.status(409).json({
        success: false,
        message:
          "Không thể chấm công ra. Trạng thái chấm công đã thay đổi, vui lòng tải lại dữ liệu.",
      });
    }

    return res.status(200).json({
      success: true,
      message:
        earlyLeaveMinutes > 0
          ? `Chấm công ra thành công. Bạn về sớm ${earlyLeaveMinutes} phút.`
          : "Chấm công ra thành công.",
      record: updatedRecord,
    });
  } catch (error) {
    console.error("Check out error:", error);

    return res.status(500).json({
      success: false,
      message: "Không thể chấm công ra.",
    });
  }
};

// =====================================================
// 4. QUẢN LÝ LẤY BẢNG CHẤM CÔNG
// GET /api/attendance/manager
// =====================================================


export const getManagerAttendance = async (req, res) => {
  try {
    const currentDate = getVietnamDateTime().date;
    const selectedDate = req.query.date || currentDate;

    // Kiểm tra định dạng và ngày thực tế YYYY-MM-DD
    const validDate =
      /^\d{4}-\d{2}-\d{2}$/.test(selectedDate) &&
      (() => {
        const [year, month, day] = selectedDate.split("-").map(Number);
        const date = new Date(Date.UTC(year, month - 1, day));

        return (
          date.getUTCFullYear() === year &&
          date.getUTCMonth() === month - 1 &&
          date.getUTCDate() === day
        );
      })();

    if (!validDate) {
      return res.status(400).json({
        success: false,
        message: "Ngày chấm công không hợp lệ.",
      });
    }

    const [schedule, employees, records] = await Promise.all([
      getSchedule(selectedDate),

      User.find({
        role: { $in: STAFF_ROLES },
      })
        .select(
          "name email employeeCode department position status isActive role"
        )
        .sort({ name: 1 }),

      // Chỉ lấy bản ghi của ngày được chọn
      Attendance.find({
        date: selectedDate,
      }).sort({ employeeName: 1 }),
    ]);

    const employeeList = employees.map((employee) => ({
      id: String(employee._id),
      employeeCode: employee.employeeCode || "",
      name: employee.name || "",
      email: employee.email || "",
      department: employee.department || "",
      position: employee.position || "",
      status: employee.status,
      isActive: employee.isActive,
      role: employee.role,
    }));

    const checkedInRecords = records.filter(
      (record) => Boolean(record.checkIn)
    );

    const checkedOutRecords = records.filter(
      (record) => Boolean(record.checkOut)
    );

    const lateRecords = records.filter(
      (record) => Number(record.lateMinutes || 0) > 0
    );

    const summary = {
      total: employees.length,
      workDays: checkedInRecords.length,
      checkedIn: checkedInRecords.length,
      checkedOut: checkedOutRecords.length,
      notCheckedIn: employees.length - checkedInRecords.length,
      lateCount: lateRecords.length,
      lateMinutes: records.reduce(
        (sum, record) =>
          sum + Number(record.lateMinutes || 0),
        0
      ),
    };

    return res.status(200).json({
      success: true,
      date: selectedDate,
      schedule,
      employees: employeeList,
      records,
      summary,
    });
  } catch (error) {
    console.error("Get manager attendance error:", error);

    return res.status(500).json({
      success: false,
      message: "Không thể tải dữ liệu quản lý chấm công.",
    });
  }
};

// =====================================================
// 5. QUẢN LÝ CẬP NHẬT GIỜ LÀM VIỆC
// PUT /api/attendance/schedule
// =====================================================

export const updateSchedule = async (req, res) => {
  try {
    const { weeklySchedule } = req.body || {};

    if (!Array.isArray(weeklySchedule) || weeklySchedule.length !== 7) {
      return res.status(400).json({
        success: false,
        message: "Lịch làm việc phải có đầy đủ 7 ngày trong tuần.",
      });
    }

    const seenDays = new Set();

    for (const item of weeklySchedule) {
      const day = Number(item.dayOfWeek);
      const start = toMinutes(item.startTime);
      const end = toMinutes(item.endTime);

      if (day < 1 || day > 7 || seenDays.has(day)) {
        return res.status(400).json({
          success: false,
          message: "Ngày trong tuần không hợp lệ hoặc bị trùng.",
        });
      }

      seenDays.add(day);

      if (typeof item.enabled !== "boolean") {
        return res.status(400).json({
          success: false,
          message: "Trạng thái ngày làm việc không hợp lệ.",
        });
      }

      if (
        item.enabled &&
        (start === null || end === null || end <= start)
      ) {
        return res.status(400).json({
          success: false,
          message: `Khung giờ ngày thứ ${day} không hợp lệ.`,
        });
      }
    }

    const normalizedSchedule = weeklySchedule
      .map((item) => ({
        dayOfWeek: Number(item.dayOfWeek),
        enabled: item.enabled,
        startTime: item.startTime,
        endTime: item.endTime,
      }))
      .sort((a, b) => a.dayOfWeek - b.dayOfWeek);

    // 1. Lưu lịch làm việc mới
    const setting = await AttendanceSetting.findOneAndUpdate(
      { key: "workSchedule" },
      {
        $set: {
          weeklySchedule: normalizedSchedule,
          startTime: normalizedSchedule[0].startTime,
          endTime: normalizedSchedule[0].endTime,
        },
        $setOnInsert: {
          key: "workSchedule",
        },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
      }
    );

    // 2. Cập nhật bản ghi chấm công đang mở trong ngày hôm nay
    const currentDate = getVietnamDateTime().date;

    const [year, month, day] = currentDate.split("-").map(Number);
    const utcDay = new Date(
      Date.UTC(year, month - 1, day)
    ).getUTCDay();

    const dayOfWeek = utcDay === 0 ? 7 : utcDay;

    const todaySchedule = normalizedSchedule.find(
      (item) => item.dayOfWeek === dayOfWeek
    );

    let updatedOpenRecords = 0;

    if (todaySchedule?.enabled) {
      const newGraceEndAt = getOvertimeGraceEnd(
        currentDate,
        todaySchedule.endTime
      );

      const updateResult = await Attendance.updateMany(
        {
          date: currentDate,
          checkIn: { $nin: ["", null] },

          $or: [
            { checkOut: "" },
            { checkOut: null },
            { checkOut: { $exists: false } },
          ],

          // Không thay đổi các phiên đã bắt đầu tăng ca
          overtimeStatus: { $in: ["not_started", null] },
        },
        {
          $set: {
            scheduledEndTime: todaySchedule.endTime,
            overtimeGraceEndsAt: newGraceEndAt,
          },
        }
      );

      updatedOpenRecords = updateResult.modifiedCount || 0;
    }

    // 3. Gửi thông báo cho nhân viên
    let notificationCount = 0;
    let notificationSent = false;

    try {
      const employees = await User.find({
        role: { $in: STAFF_ROLES },
        isActive: true,
        status: { $ne: "resigned" },
      }).select("_id");

      if (employees.length > 0) {
        const dayNames = [
          "Thứ 2",
          "Thứ 3",
          "Thứ 4",
          "Thứ 5",
          "Thứ 6",
          "Thứ 7",
          "Chủ nhật",
        ];

        const scheduleText = normalizedSchedule
          .map((item) =>
            item.enabled
              ? `${dayNames[item.dayOfWeek - 1]}: ${item.startTime} - ${item.endTime}`
              : `${dayNames[item.dayOfWeek - 1]}: Nghỉ`
          )
          .join("; ");

        const notifications = employees.map((employee) => ({
          recipient: employee._id,
          type: "work_schedule_updated",
          title: "Thông báo thay đổi lịch làm việc",
          message:
            `Quản lý đã cập nhật lịch làm việc: ${scheduleText}. ` +
            "Lịch mới áp dụng cho các lượt chấm công tiếp theo. " +
            "Các bản ghi đang làm việc hôm nay được cập nhật giờ kết thúc ca; " +
            "lịch sử đã hoàn tất và phiên tăng ca đang hoạt động được giữ nguyên.",
          isRead: false,
        }));

        const inserted = await Notification.insertMany(
          notifications,
          { ordered: false }
        );

        notificationCount = inserted.length;
      }

      notificationSent = true;
    } catch (notificationError) {
      console.error(
        "Send schedule notifications error:",
        notificationError
      );
    }

    return res.status(200).json({
      success: true,
      message: "Cập nhật lịch làm việc thành công.",
      notificationSent,
      notificationCount,
      updatedOpenRecords,
      weeklySchedule: setting.weeklySchedule,
    });
  } catch (error) {
    console.error("Update schedule error:", error);

    return res.status(500).json({
      success: false,
      message: "Không thể cập nhật lịch làm việc.",
    });
  }
};


// =====================================================
// 6. LẤY LỊCH LÀM VIỆC
// GET /api/attendance/schedule
// =====================================================

export const getWorkSchedule = async (req, res) => {
  try {
    const setting = await AttendanceSetting.findOne({
      key: "workSchedule",
    });

    const schedule = await getSchedule();

    return res.status(200).json({
      success: true,
      schedule,
      weeklySchedule:
        setting?.weeklySchedule?.length
          ? setting.weeklySchedule
          : DEFAULT_WEEKLY_SCHEDULE,
    });
  } catch (error) {
    console.error("Get work schedule error:", error);

    return res.status(500).json({
      success: false,
      message: "Không thể lấy lịch làm việc.",
    });
  }
};
// =====================================================
// 7. QUẢN LÝ XEM LỊCH SỬ CHẤM CÔNG THEO KHOẢNG NGÀY
// GET /api/attendance/manager/history?from=YYYY-MM-DD&to=YYYY-MM-DD
// =====================================================

export const getManagerAttendanceHistory = async (req, res) => {
  try {
    const { from, to } = req.query;

    const isValidDate = (value) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) {
        return false;
      }

      const [year, month, day] = value.split("-").map(Number);
      const date = new Date(Date.UTC(year, month - 1, day));

      return (
        date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day
      );
    };

    if (!isValidDate(from) || !isValidDate(to)) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng chọn khoảng ngày hợp lệ.",
      });
    }

    if (from > to) {
      return res.status(400).json({
        success: false,
        message: "Ngày bắt đầu không được lớn hơn ngày kết thúc.",
      });
    }

    const records = await Attendance.find({
      date: {
        $gte: from,
        $lte: to,
      },
    }).sort({
      date: -1,
      employeeName: 1,
    });

    const checkedInRecords = records.filter(
      (record) => Boolean(record.checkIn)
    );

    const lateRecords = records.filter(
      (record) => Number(record.lateMinutes || 0) > 0
    );

    const earlyLeaveRecords = records.filter(
      (record) => Number(record.earlyLeaveMinutes || 0) > 0
    );

    const summary = {
      totalRecords: records.length,

      // Tổng lượt công có chấm công vào
      workDays: checkedInRecords.length,

      // Tổng lượt đi muộn
      lateCount: lateRecords.length,

      // Tổng số phút đi muộn
      lateMinutes: records.reduce(
        (sum, record) =>
          sum + Math.max(0, Number(record.lateMinutes || 0)),
        0
      ),

      // Tổng lượt về sớm
      earlyLeaveCount: earlyLeaveRecords.length,

      // Tổng số phút về sớm
      earlyLeaveMinutes: records.reduce(
        (sum, record) =>
          sum + Math.max(0, Number(record.earlyLeaveMinutes || 0)),
        0
      ),

      // Tổng lượt đã chấm công ra
      checkedOut: records.filter(
        (record) => Boolean(record.checkOut)
      ).length,
    };

    return res.status(200).json({
      success: true,
      from,
      to,
      summary,
      records,
    });
  } catch (error) {
    console.error("Get manager attendance history error:", error);

    return res.status(500).json({
      success: false,
      message: "Không thể tải lịch sử chấm công.",
    });
  }
};


export const startOvertime = async (req, res) => {
  try {
    if (!ensureEmployeeCanAttend(req.user, res)) return;

    const now = getVietnamDateTime();

    const record = await Attendance.findOne({
      employeeId: req.user._id,
      date: now.date,
    });

    if (!record || !record.checkIn) {
      return res.status(400).json({
        success: false,
        message: "Bạn chưa chấm công vào hôm nay.",
      });
    }

    if (record.checkOut) {
      return res.status(409).json({
        success: false,
        message: "Bản ghi chấm công đã kết thúc.",
      });
    }

    if (record.overtimeStatus === "active") {
      return res.status(409).json({
        success: false,
        message: "Bạn đã bắt đầu tăng ca.",
      });
    }

    if (record.overtimeStatus !== "not_started") {
      return res.status(409).json({
        success: false,
        message: "Trạng thái tăng ca không hợp lệ.",
      });
    }

    const endAt = vietnamDateTimeToDate(
      record.date,
      record.scheduledEndTime
    );

    const graceEndAt = record.overtimeGraceEndsAt
      ? new Date(record.overtimeGraceEndsAt)
      : getOvertimeGraceEnd(
        record.date,
        record.scheduledEndTime
      );

    const currentTime = new Date(now.timestamp).getTime();
    const scheduledEndTimestamp = new Date(endAt).getTime();
    const graceEndTimestamp = new Date(graceEndAt).getTime();

    if (
      !Number.isFinite(currentTime) ||
      !Number.isFinite(scheduledEndTimestamp) ||
      !Number.isFinite(graceEndTimestamp)
    ) {
      return res.status(500).json({
        success: false,
        message: "Dữ liệu thời gian chấm công không hợp lệ.",
      });
    }

    // Chưa đến giờ kết thúc ca
    if (currentTime < scheduledEndTimestamp) {
      return res.status(400).json({
        success: false,
        message: "Chưa đến giờ kết thúc ca làm việc. Bạn chưa thể bắt đầu tăng ca.",
      });
    }

    // Đã hết 5 phút chờ bắt đầu tăng ca
    if (currentTime >= graceEndTimestamp) {
      return res.status(400).json({
        success: false,
        message: "Đã hết 5 phút cho phép bắt đầu tăng ca.",
      });
    }

    const updatedRecord = await Attendance.findOneAndUpdate(
      {
        _id: record._id,
        checkOut: "",
        overtimeStatus: "not_started",
        overtimeGraceEndsAt: { $gt: new Date(currentTime) },
      },
      {
        $set: {
          overtimeStatus: "active",
          overtimeStartedAt: new Date(currentTime),
        },
      },
      { new: true }
    );

    if (!updatedRecord) {
      return res.status(409).json({
        success: false,
        message:
          "Không thể bắt đầu tăng ca. Trạng thái chấm công đã thay đổi hoặc đã hết thời gian.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Đã bắt đầu tăng ca.",
      record: updatedRecord,
    });
  } catch (error) {
    console.error("Start overtime error:", error);

    return res.status(500).json({
      success: false,
      message: "Không thể bắt đầu tăng ca.",
    });
  }
};


export const endOvertime = async (req, res) => {
  try {
    if (!ensureEmployeeCanAttend(req.user, res)) return;

    const now = getVietnamDateTime();

    const record = await Attendance.findOne({
      employeeId: req.user._id,
      date: now.date,
    });

    if (!record || !record.checkIn) {
      return res.status(400).json({
        success: false,
        message: "Không tìm thấy bản ghi chấm công.",
      });
    }

    if (
      record.checkOut ||
      record.overtimeStatus !== "active" ||
      !record.overtimeStartedAt
    ) {
      return res.status(409).json({
        success: false,
        message: "Bạn không có phiên tăng ca đang hoạt động.",
      });
    }

    const overtimeMinutes = Math.max(
      0,
      Math.floor(
        (now.timestamp.getTime() -
          record.overtimeStartedAt.getTime()) /
        60000
      )
    );

    const updatedRecord = await Attendance.findOneAndUpdate(
      {
        _id: record._id,
        checkOut: "",
        overtimeStatus: "active",
      },
      {
        $set: {
          checkOut: now.time,
          checkOutAt: now.timestamp,
          overtimeEndedAt: now.timestamp,
          overtimeMinutes,
          overtimeStatus: "completed",
          checkoutType: "manual",
          earlyLeaveMinutes: 0,
        },
      },
      { new: true }
    );

    if (!updatedRecord) {
      return res.status(409).json({
        success: false,
        message: "Không thể kết thúc tăng ca. Vui lòng tải lại dữ liệu.",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Đã kết thúc tăng ca. Tổng thời gian: ${overtimeMinutes} phút.`,
      record: updatedRecord,
    });
  } catch (error) {
    console.error("End overtime error:", error);

    return res.status(500).json({
      success: false,
      message: "Không thể kết thúc tăng ca.",
    });
  }
};

export const autoCheckoutAttendance = async (req, res) => {
  try {
    const now = new Date();

    const pendingRecords = await Attendance.find({
      checkIn: { $nin: ["", null] },
      $or: [
        { checkOut: "" },
        { checkOut: null },
        { checkOut: { $exists: false } },
      ],
      overtimeStatus: { $in: ["not_started", null] },
      overtimeGraceEndsAt: { $lte: now },
    }).limit(500);

    let closedCount = 0;

    for (const record of pendingRecords) {
      const scheduledEndAt = vietnamDateTimeToDate(
        record.date,
        record.scheduledEndTime
      );

      const result = await Attendance.updateOne(
        {
          _id: record._id,
          $or: [
            { checkOut: "" },
            { checkOut: null },
            { checkOut: { $exists: false } },
          ],
          overtimeStatus: { $in: ["not_started", null] },
          overtimeGraceEndsAt: { $lte: now },
        },
        {
          $set: {
            checkOut: record.scheduledEndTime,
            checkOutAt: scheduledEndAt,
            earlyLeaveMinutes: 0,
            overtimeMinutes: 0,
            overtimeStatus: "auto_closed",
            checkoutType: "auto",
          },
        }
      );

      if (result.modifiedCount > 0) {
        closedCount++;
      }
    }

    return res.status(200).json({
      success: true,
      message: "Đã kiểm tra chấm công tự động.",
      checked: pendingRecords.length,
      closed: closedCount,
    });
  } catch (error) {
    console.error("Auto checkout attendance error:", error);

    return res.status(500).json({
      success: false,
      message: "Không thể tự động kết thúc chấm công.",
    });
  }
};
