
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  Clock,
  CalendarDays,
  CheckCircle2,
  AlertCircle,
  LoaderCircle,
  RefreshCw,
  Hourglass,
  Timer,
} from "lucide-react";

import "./Attendance.css";

// ========================================
// API CONFIG
// ========================================

const RAW_API_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000";

const API_BASE = RAW_API_URL
  .replace(/\/+$/, "")
  .replace(/\/api$/i, "");

const API_URL = `${API_BASE}/api/attendance`;

// ========================================
// TIỆN ÍCH
// ========================================

const getToken = () =>
  localStorage.getItem("token") ||
  localStorage.getItem("authToken") ||
  localStorage.getItem("accessToken");

const getVietnamToday = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

const formatDate = (date) => {
  if (!date) return "--";

  const value = String(date).slice(0, 10);

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-");
    return `${day}/${month}/${year}`;
  }

  return "--";
};

const toMinutes = (time) => {
  if (!time || !/^\d{2}:\d{2}$/.test(time)) {
    return null;
  }

  const [hours, minutes] = time.split(":").map(Number);

  if (hours > 23 || minutes > 59) {
    return null;
  }

  return hours * 60 + minutes;
};

const formatDuration = (value) => {
  const totalMinutes = Math.max(0, Number(value) || 0);

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) {
    return `${minutes} phút`;
  }

  if (minutes === 0) {
    return `${hours} giờ`;
  }

  return `${hours} giờ ${minutes} phút`;
};


const calculateLate = (checkIn, startTime) => {
  const actual = toMinutes(checkIn);
  const expected = toMinutes(startTime);

  if (actual === null || expected === null) {
    return 0;
  }

  return Math.max(0, actual - expected);
};


const getVietnamDateTimeStamp = (date, time) => {
  if (!date || !time) return null;

  // Lấy phần ngày YYYY-MM-DD
  const datePart = String(date).slice(0, 10);

  // Lấy phần giờ HH:mm
  const timePart = String(time).slice(0, 5);

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(datePart) ||
    !/^\d{2}:\d{2}$/.test(timePart)
  ) {
    return null;
  }

  const value = new Date(
    `${datePart}T${timePart}:00+07:00`
  );

  return Number.isNaN(value.getTime())
    ? null
    : value.getTime();
};


const formatCountdown = (milliseconds) => {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
};

const getOvertimeLabel = (record) => {
  switch (record?.overtimeStatus) {
    case "active": return "Đang tăng ca";
    case "completed": return `Đã tăng ca ${Number(record.overtimeMinutes || 0)} phút`;
    case "auto_closed": return "Đã tự động kết thúc";
    default: return "";
  }
};

const readUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user") || "{}");
  } catch {
    return {};
  }
};

// ========================================
// API REQUEST
// ========================================

async function request(path, options = {}) {
  const token = getToken();

  if (!token) {
    throw new Error(
      "Phiên đăng nhập không tồn tại. Vui lòng đăng nhập lại."
    );
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...(options.body
        ? { "Content-Type": "application/json" }
        : {}),
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok || data.success === false) {
    throw new Error(
      data.message ||
      `Không thể thực hiện yêu cầu (${response.status}).`
    );
  }

  return data;
}

// ========================================
// COMPONENT CHẤM CÔNG
// ========================================

export default function Attendance() {
  const [records, setRecords] = useState([]);
  const [todayRecord, setTodayRecord] = useState(null);

  const [schedule, setSchedule] = useState({
    startTime: "08:30",
    endTime: "17:30",
  });

  const [month, setMonth] = useState(
    getVietnamToday().slice(0, 7)
  );

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState("");
  // PHÂN TRANG LỊCH SỬ CHẤM CÔNG
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;

  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [currentTime, setCurrentTime] = useState(Date.now());

  const user = useMemo(() => readUser(), []);

  useEffect(() => {
    const timer = window.setInterval(() => setCurrentTime(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // ========================================
  // TẢI DỮ LIỆU
  // ========================================

  const loadData = useCallback(async (options = {}) => {
    // Khi gọi từ nút làm mới, React truyền event vào callback.
    // Vì vậy chỉ coi là đồng bộ nền khi options.silent === true.
    const silent = options?.silent === true;

    try {
      if (!silent) {
        setLoading(true);
        setError("");
      }

      const data = await request(
        `/me?month=${encodeURIComponent(month)}`
      );

      setRecords(
        Array.isArray(data.records) ? data.records : []
      );

      setTodayRecord(data.todayRecord || null);

      if (data.schedule) {
        setSchedule((previous) => ({
          ...previous,
          ...data.schedule,
        }));
      }
    } catch (err) {
      console.error("Load attendance error:", err);

      // Không làm gián đoạn giao diện khi một lần đồng bộ nền thất bại.
      if (!silent) {
        setError(
          err.message || "Không thể tải dữ liệu chấm công."
        );
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [month]);

  // Tải dữ liệu lần đầu và khi thay đổi tháng.
  useEffect(() => {
    loadData();
  }, [loadData]);

  // Tự động đồng bộ dữ liệu chấm công mỗi 15 giây.
  // Đặt sau khai báo loadData để tránh lỗi dùng biến trước khi khởi tạo.
  useEffect(() => {
    const timer = window.setInterval(() => {
      loadData({ silent: true });
    }, 15000);

    return () => window.clearInterval(timer);
  }, [loadData]);

  // ========================================
  // TRẠNG THÁI HÔM NAY
  // ========================================

  const checkedIn = Boolean(
    todayRecord?.checkIn || todayRecord?.checkInTime
  );

  const checkedOut = Boolean(
    todayRecord?.checkOut || todayRecord?.checkOutTime
  );

  const todayCheckIn =
    todayRecord?.checkIn ||
    todayRecord?.checkInTime ||
    "--:--";

  const todayCheckOut =
    todayRecord?.checkOut ||
    todayRecord?.checkOutTime ||
    "--:--";

  const lateMinutes = Number.isFinite(
    Number(todayRecord?.lateMinutes)
  )
    ? Number(todayRecord?.lateMinutes)
    : calculateLate(todayCheckIn, schedule.startTime);

  const earlyLeaveMinutes =
    Number(todayRecord?.earlyLeaveMinutes) || 0;

  const overtimeStatus = todayRecord?.overtimeStatus || "not_started";

  // Ưu tiên lịch đã được lưu tại thời điểm nhân viên chấm công.
  const todayStartTime =
    todayRecord?.scheduledStartTime || schedule.startTime;

  const todayEndTime =
    todayRecord?.scheduledEndTime || schedule.endTime;

  const scheduledEndAt = getVietnamDateTimeStamp(
    todayRecord?.date || getVietnamToday(),
    todayEndTime
  );

  const graceEndAt = todayRecord?.overtimeGraceEndsAt
    ? new Date(todayRecord.overtimeGraceEndsAt).getTime()
    : scheduledEndAt !== null
      ? scheduledEndAt + 5 * 60 * 1000
      : null;

  // Thời gian còn lại đến giờ kết thúc ca (giai đoạn 1).
  const isBeforeScheduledEnd =
    checkedIn &&
    !checkedOut &&
    scheduledEndAt !== null &&
    currentTime < scheduledEndAt &&
    overtimeStatus === "not_started";

  const shiftRemaining = isBeforeScheduledEnd
    ? scheduledEndAt - currentTime
    : 0;

  const isAfterScheduledEnd =
    checkedIn && !checkedOut &&
    scheduledEndAt !== null &&
    currentTime >= scheduledEndAt;

  const isGracePeriod =
    isAfterScheduledEnd &&
    graceEndAt !== null &&
    currentTime < graceEndAt &&
    overtimeStatus === "not_started";

  const isOvertimeActive = overtimeStatus === "active" && !checkedOut;
  const graceRemaining = isGracePeriod && graceEndAt !== null
    ? graceEndAt - currentTime
    : 0;
  const overtimeMinutes = Number(todayRecord?.overtimeMinutes || 0);
  const overtimeLabel = getOvertimeLabel(todayRecord);

  // ========================================
  // CHẤM CÔNG VÀO / RA
  // ========================================

  const handleAttendance = async (type) => {
    if (submitting || loading) return;

    if (type === "check-in" && checkedIn) return;

    if (
      type === "check-out" &&
      (!checkedIn || checkedOut || isAfterScheduledEnd || isOvertimeActive)
    ) return;

    try {
      setSubmitting(type);
      setError("");
      setMessage("");

      const data = await request(
        type === "check-in" ? "/check-in" : "/check-out",
        {
          method: type === "check-in" ? "POST" : "PATCH",
        }
      );

      setMessage(data.message || "Chấm công thành công.");

      await loadData();
    } catch (err) {
      console.error("Attendance action error:", err);

      setError(
        err.message || "Không thể thực hiện chấm công."
      );

      await loadData();
    } finally {
      setSubmitting("");
    }
  };

  const handleOvertime = async (type) => {
    if (submitting || loading) return;
    if (type === "start" && !isGracePeriod) return;
    if (type === "end" && !isOvertimeActive) return;

    try {
      setSubmitting(`overtime-${type}`);
      setError("");
      setMessage("");
      const data = await request(
        type === "start" ? "/overtime/start" : "/overtime/end",
        { method: "POST" }
      );
      setMessage(data.message || "Cập nhật tăng ca thành công.");
      await loadData();
    } catch (err) {
      console.error("Overtime action error:", err);
      setError(err.message || "Không thể thực hiện thao tác tăng ca.");
      await loadData();
    } finally {
      setSubmitting("");
    }
  };

  // ========================================
  // LỊCH SỬ CHẤM CÔNG
  // ========================================

  const history = useMemo(() => {
    return [...records].sort((a, b) =>
      String(b.date || "").localeCompare(String(a.date || ""))
    );
  }, [records]);

  // ========================================
  // LOGIC PHÂN TRANG
  // ========================================

  const totalPages = Math.max(
    1,
    Math.ceil(history.length / itemsPerPage)
  );

  const safeCurrentPage = Math.min(currentPage, totalPages);

  const paginatedHistory = useMemo(() => {
    const startIndex = (safeCurrentPage - 1) * itemsPerPage;

    return history.slice(
      startIndex,
      startIndex + itemsPerPage
    );
  }, [history, safeCurrentPage]);

  const displayedFrom =
    history.length === 0
      ? 0
      : (safeCurrentPage - 1) * itemsPerPage + 1;

  const displayedTo = Math.min(
    safeCurrentPage * itemsPerPage,
    history.length
  );

  const goToPage = (page) => {
    if (page < 1 || page > totalPages) return;
    setCurrentPage(page);
  };

  // ========================================
  // RENDER
  // ========================================

  return (
    <div className="employee-page attendance-page">

      {/* TIÊU ĐỀ */}
      <div className="employee-section-title">
        <h1>Chấm công</h1>
        <p>
          Xin chào {user.name || "nhân viên"}, theo dõi thời gian
          làm việc của bạn tại đây.
        </p>
      </div>

      {/* THÔNG BÁO LỖI */}
      {error && (
        <div className="attendance-alert error" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* THÔNG BÁO THÀNH CÔNG */}
      {message && (
        <div className="attendance-alert success" role="status">
          <CheckCircle2 size={18} />
          <span>{message}</span>
        </div>
      )}

      {/* CHẤM CÔNG HÔM NAY */}
      <section className="employee-panel attendance-panel">
        <div className="employee-panel-heading">
          <div>
            <h2>Chấm công hôm nay</h2>
            <p>Ghi nhận giờ vào và giờ ra của bạn.</p>
          </div>

          <Clock color="#3986e8" size={25} />
        </div>

        {/* GIỜ LÀM VIỆC */}
        <div className="attendance-schedule-info">
          <span>
            <strong>Giờ bắt đầu:</strong>{" "}
            {todayStartTime}
          </span>

          <span>
            <strong>Giờ kết thúc:</strong>{" "}
            {todayEndTime}
          </span>
        </div>

        {/* GIỜ VÀO / RA */}
        <div className="attendance-time">
          <div className="attendance-time-box">
            <span>GIỜ VÀO</span>
            <h2>{todayCheckIn}</h2>
          </div>

          <div className="attendance-time-divider" />

          <div className="attendance-time-box">
            <span>GIỜ RA</span>
            <h2>{todayCheckOut}</h2>
          </div>
        </div>

        {/* TRẠNG THÁI ĐI MUỘN */}
        {checkedIn && (
          <div
            className={`attendance-alert ${lateMinutes > 0 ? "warning" : "success"
              }`}
          >
            {lateMinutes > 0 ? (
              <AlertCircle size={18} />
            ) : (
              <CheckCircle2 size={18} />
            )}

            <span>
              {lateMinutes > 0
                ? `Bạn đã đi muộn ${formatDuration(lateMinutes)}.`
                : "Bạn đã chấm công đúng giờ."}
            </span>
          </div>
        )}

        {/* TRẠNG THÁI VỀ SỚM */}
        {checkedOut && earlyLeaveMinutes > 0 && (
          <div className="attendance-alert warning">
            <AlertCircle size={18} />
            <span>
              Bạn đã về sớm {earlyLeaveMinutes} phút.
            </span>
          </div>
        )}

        {/* GIAI ĐOẠN 1: ĐẾM NGƯỢC ĐẾN GIỜ KẾT THÚC CA */}
        {isBeforeScheduledEnd && (
          <div className="attendance-overtime-notice shift-countdown">
            <div className="attendance-overtime-notice-icon"><Clock size={20} /></div>
            <div className="attendance-overtime-notice-content">
              <strong>Thời gian làm việc còn lại</strong>
              <span>Ca làm việc kết thúc lúc {todayEndTime}. Sau đó bạn có 5 phút để bắt đầu tăng ca.</span>
              <b className="attendance-countdown shift-countdown-value">{formatCountdown(shiftRemaining)}</b>
            </div>
          </div>
        )}

        {/* GIAI ĐOẠN 2: ĐẾM NGƯỢC 5 PHÚT CHỜ BẮT ĐẦU TĂNG CA */}
        {checkedIn && overtimeStatus === "not_started" && isGracePeriod && (
          <div className="attendance-overtime-notice grace">
            <div className="attendance-overtime-notice-icon"><Hourglass size={20} /></div>
            <div className="attendance-overtime-notice-content">
              <strong>Đang trong 5 phút chờ tăng ca</strong>
              <span>Bạn cần bắt đầu tăng ca trước khi thời gian chờ kết thúc.</span>
              <b className="attendance-countdown">{formatCountdown(graceRemaining)}</b>
            </div>
          </div>
        )}

        {checkedIn && overtimeStatus === "not_started" && isAfterScheduledEnd && !isGracePeriod && !checkedOut && (
          <div className="attendance-overtime-notice expired">
            <div className="attendance-overtime-notice-icon"><AlertCircle size={20} /></div>
            <div className="attendance-overtime-notice-content">
              <strong>Đã hết thời gian bắt đầu tăng ca</strong>
              <span>Hệ thống đang chờ tác vụ tự động kết thúc chấm công tại giờ kết thúc ca.</span>
            </div>
          </div>
        )}

        {isOvertimeActive && (
          <div className="attendance-overtime-notice active">
            <div className="attendance-overtime-notice-icon"><Timer size={20} /></div>
            <div className="attendance-overtime-notice-content">
              <strong>Bạn đang trong thời gian tăng ca</strong>
              <span>
                Bắt đầu lúc {todayRecord?.overtimeStartedAt
                  ? new Date(todayRecord.overtimeStartedAt).toLocaleTimeString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit",
                  })
                  : "--:--"}
              </span>
            </div>
          </div>
        )}

        {checkedOut && overtimeLabel && (
          <div className={`attendance-overtime-notice ${overtimeStatus === "auto_closed" ? "expired" : "completed"}`}>
            <div className="attendance-overtime-notice-icon"><CheckCircle2 size={20} /></div>
            <div className="attendance-overtime-notice-content">
              <strong>{overtimeLabel}</strong>
              {overtimeStatus === "completed" && <span>Tổng thời gian tăng ca: {overtimeMinutes} phút.</span>}
            </div>
          </div>
        )}

        {/* NÚT CHẤM CÔNG VÀ TĂNG CA */}
        <div className="attendance-actions">
          {!checkedIn && (
            <button type="button" className="attendance-button check-in-button"
              disabled={loading || Boolean(submitting)}
              onClick={() => handleAttendance("check-in")}>
              {submitting === "check-in" ? <LoaderCircle className="attendance-spinner" size={18} /> : <CheckCircle2 size={18} />}
              Chấm công vào
            </button>
          )}

          {checkedIn && !checkedOut && !isAfterScheduledEnd && !isOvertimeActive && (
            <button type="button" className="attendance-button check-out-button"
              disabled={loading || Boolean(submitting)}
              onClick={() => handleAttendance("check-out")}>
              {submitting === "check-out" ? <LoaderCircle className="attendance-spinner" size={18} /> : <Clock size={18} />}
              Chấm công ra
            </button>
          )}

          {isGracePeriod && (
            <button type="button" className="attendance-button overtime-start-button"
              disabled={loading || Boolean(submitting)}
              onClick={() => handleOvertime("start")}>
              {submitting === "overtime-start" ? <LoaderCircle className="attendance-spinner" size={18} /> : <Timer size={18} />}
              Bắt đầu tăng ca
            </button>
          )}

          {isOvertimeActive && (
            <button type="button" className="attendance-button overtime-end-button"
              disabled={loading || Boolean(submitting)}
              onClick={() => handleOvertime("end")}>
              {submitting === "overtime-end" ? <LoaderCircle className="attendance-spinner" size={18} /> : <CheckCircle2 size={18} />}
              Kết thúc tăng ca
            </button>
          )}

          {checkedOut && (
            <div className="attendance-finished-state">
              <CheckCircle2 size={18} />
              {overtimeStatus === "completed"
                ? `Đã hoàn tất chấm công và tăng ca (${overtimeMinutes} phút)`
                : overtimeStatus === "auto_closed"
                  ? "Hệ thống đã tự động kết thúc chấm công"
                  : "Đã hoàn tất chấm công hôm nay"}
            </div>
          )}
        </div>

        {loading && (
          <p className="attendance-loading">
            Đang tải dữ liệu chấm công...
          </p>
        )}
      </section>

      {/* LỊCH SỬ CHẤM CÔNG */}
      <section className="employee-panel attendance-history-panel">
        <div className="attendance-history-heading">
          <div className="attendance-history-title">
            <h2>Lịch sử chấm công</h2>
            <p>Danh sách các lần chấm công theo tháng.</p>
          </div>

          {/* CHỌN THÁNG VÀ LÀM MỚI */}
          <div className="attendance-history-tools">
            <div className="attendance-month-wrapper">
              <CalendarDays
                size={17}
                className="attendance-month-icon"
              />

              <input
                type="month"
                aria-label="Chọn tháng chấm công"
                className="attendance-month-input"
                value={month}
                onChange={(event) => {
                  setMonth(event.target.value);
                  setCurrentPage(1);
                }}
              />
            </div>

            <button
              type="button"
              className="attendance-refresh"
              onClick={loadData}
              disabled={loading}
              title="Làm mới dữ liệu"
              aria-label="Làm mới dữ liệu"
            >
              <RefreshCw
                size={17}
                className={
                  loading ? "attendance-refresh-spinning" : ""
                }
              />
            </button>
          </div>
        </div>

        {/* DESKTOP TABLE */}
        <div className="employee-table-scroll">
          <table className="employee-table">
            <thead>
              <tr>
                <th>NGÀY</th>
                <th>GIỜ VÀO</th>
                <th>GIỜ RA</th>
                <th>ĐI MUỘN</th>
                <th>VỀ SỚM</th>
                <th>TĂNG CA</th>
                <th>TRẠNG THÁI</th>
              </tr>
            </thead>

            <tbody>
              {history.length === 0 ? (
                <tr>
                  <td colSpan="7" className="attendance-empty">
                    <CalendarDays size={25} />
                    <p>
                      {loading
                        ? "Đang tải dữ liệu..."
                        : "Chưa có lịch sử chấm công."}
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedHistory.map((item) => {
                  const late = Number.isFinite(
                    Number(item.lateMinutes)
                  )
                    ? Number(item.lateMinutes)
                    : calculateLate(
                      item.checkIn,
                      schedule.startTime
                    );

                  const early =
                    Number(item.earlyLeaveMinutes) || 0;

                  const hasCheckIn = Boolean(item.checkIn);
                  const hasCheckOut = Boolean(item.checkOut);

                  const status = !hasCheckIn
                    ? "Chưa chấm công"
                    : item.overtimeStatus === "auto_closed"
                      ? "Tự động kết thúc"
                      : item.overtimeStatus === "completed"
                        ? "Đã tăng ca"
                        : !hasCheckOut
                          ? item.overtimeStatus === "active" ? "Đang tăng ca" : "Đang làm việc"
                          : late > 0
                            ? "Đi muộn"
                            : "Đúng giờ";

                  const statusClass = !hasCheckIn
                    ? "none"
                    : item.overtimeStatus === "auto_closed"
                      ? "auto"
                      : item.overtimeStatus === "completed"
                        ? "overtime"
                        : !hasCheckOut
                          ? "working"
                          : late > 0
                            ? "late"
                            : "present";

                  return (
                    <tr key={item._id || item.date}>
                      <td>{formatDate(item.date)}</td>
                      <td>{item.checkIn || "--:--"}</td>
                      <td>{item.checkOut || "--:--"}</td>
                      <td>
                        <span
                          className={
                            late > 0 ? "attendance-late" : ""
                          }
                        >
                          {formatDuration(late)}
                        </span>
                      </td>
                      <td>{formatDuration(early)}</td>
                      <td>
                        {item.overtimeStatus === "completed"
                          ? formatDuration(item.overtimeMinutes)
                          : item.overtimeStatus === "active"
                            ? "Đang tăng ca"
                            : item.overtimeStatus === "auto_closed"
                              ? "Không tăng ca"
                              : "--"}
                      </td>
                      <td>
                        <span
                          className={`attendance-status ${statusClass}`}
                        >
                          {status}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* MOBILE CARD LIST */}
        <div className="attendance-mobile-list">
          {history.length === 0 ? (
            <div className="attendance-mobile-empty">
              <CalendarDays size={28} />
              <p>
                {loading
                  ? "Đang tải dữ liệu..."
                  : "Chưa có lịch sử chấm công."}
              </p>
            </div>
          ) : (
            paginatedHistory.map((item) => {
              const late = Number.isFinite(
                Number(item.lateMinutes)
              )
                ? Number(item.lateMinutes)
                : calculateLate(
                  item.checkIn,
                  schedule.startTime
                );

              const early =
                Number(item.earlyLeaveMinutes) || 0;

              const hasCheckIn = Boolean(item.checkIn);
              const hasCheckOut = Boolean(item.checkOut);

              const status = !hasCheckIn
                ? "Chưa chấm công"
                : item.overtimeStatus === "auto_closed"
                  ? "Tự động kết thúc"
                  : item.overtimeStatus === "completed"
                    ? "Đã tăng ca"
                    : !hasCheckOut
                      ? item.overtimeStatus === "active" ? "Đang tăng ca" : "Đang làm việc"
                      : late > 0
                        ? "Đi muộn"
                        : "Đúng giờ";

              const statusClass = !hasCheckIn
                ? "none"
                : item.overtimeStatus === "auto_closed"
                  ? "auto"
                  : item.overtimeStatus === "completed"
                    ? "overtime"
                    : !hasCheckOut
                      ? "working"
                      : late > 0
                        ? "late"
                        : "present";

              return (
                <article
                  className="attendance-mobile-card"
                  key={item._id || item.date}
                >
                  <div className="attendance-mobile-card-head">
                    <div className="attendance-mobile-date">
                      <CalendarDays size={15} />
                      <strong>{formatDate(item.date)}</strong>
                    </div>

                    <span
                      className={`attendance-status ${statusClass}`}
                    >
                      {status}
                    </span>
                  </div>

                  <div className="attendance-mobile-details">
                    <div className="attendance-mobile-detail">
                      <span>Giờ vào</span>
                      <strong>{item.checkIn || "--:--"}</strong>
                    </div>

                    <div className="attendance-mobile-detail">
                      <span>Giờ ra</span>
                      <strong>{item.checkOut || "--:--"}</strong>
                    </div>

                    <div className="attendance-mobile-detail">
                      <span>Đi muộn</span>
                      <strong
                        className={
                          late > 0 ? "attendance-late" : ""
                        }
                      >
                        {formatDuration(late)}
                      </strong>
                    </div>

                    <div className="attendance-mobile-detail">
                      <span>Về sớm</span>
                      <strong>{formatDuration(early)}</strong>
                    </div>
                    <div className="attendance-mobile-detail">
                      <span>Tăng ca</span>
                      <strong>
                        {item.overtimeStatus === "completed"
                          ? `${Number(item.overtimeMinutes || 0)} phút`
                          : item.overtimeStatus === "active" ? "Đang tăng ca"
                            : item.overtimeStatus === "auto_closed" ? "Không tăng ca" : "--"}
                      </strong>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* PHÂN TRANG */}
        {history.length > 0 && (
          <div className="attendance-pagination">
            <div className="attendance-pagination-info">
              Đang xem{" "}
              <strong>
                {displayedFrom}–{displayedTo}
              </strong>
              {" "}trên tổng{" "}
              <strong>{history.length}</strong>
              {" "}bản ghi
            </div>

            <div className="attendance-pagination-controls">
              <button
                type="button"
                className="attendance-page-btn"
                disabled={safeCurrentPage === 1}
                onClick={() => goToPage(safeCurrentPage - 1)}
              >
                Trang trước
              </button>

              <div className="attendance-page-numbers">
                {Array.from(
                  { length: totalPages },
                  (_, index) => index + 1
                ).map((page) => (
                  <button
                    key={page}
                    type="button"
                    className={`attendance-page-number ${safeCurrentPage === page ? "active" : ""
                      }`}
                    onClick={() => goToPage(page)}
                  >
                    {page}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="attendance-page-btn"
                disabled={safeCurrentPage === totalPages}
                onClick={() => goToPage(safeCurrentPage + 1)}
              >
                Trang sau
              </button>
            </div>
          </div>
        )}

      </section>
    </div>
  );
}
