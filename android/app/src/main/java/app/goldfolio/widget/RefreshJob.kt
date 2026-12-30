package app.goldfolio.widget

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.os.PersistableBundle
import java.util.concurrent.ConcurrentHashMap

/**
 * Lấy số liệu mới trong job nền. Không gọi mạng ngay trong widget vì Android chỉ cho vài giây,
 * mà server đang ngủ có thể mất tới cả phút mới trả lời. Job chạy khi có mạng.
 *
 * Có hai loại job: chạy một lần (widget tới nhịp, hoặc người dùng bấm) và lịch mỗi giờ. Lịch mỗi giờ chạy
 * cả khi không có widget trên màn hình, để server và DB miễn phí không bị dừng vì lâu không dùng.
 */
class RefreshJob : JobService() {
    /** Hai loại job có thể chạy cùng lúc, nên giữ luồng theo từng job */
    private val workers = ConcurrentHashMap<Int, Thread>()

    override fun onStartJob(params: JobParameters): Boolean {
        val connection = Prefs.connection(this)
        if (connection == null) {
            GoldWidgetProvider.render(this)
            return false
        }
        val manual = params.extras.getInt(EXTRA_MANUAL, 0) == 1
        val worker = Thread {
            try {
                Prefs.saveData(this, WidgetApi.fetch(connection))
                if (!manual) Prefs.saveAutoUpdated(this, System.currentTimeMillis())
            } catch (e: WidgetApiException) {
                Prefs.saveError(this, e.message ?: "Chưa cập nhật được")
            } catch (e: Exception) {
                Prefs.saveError(this, "Chưa cập nhật được")
            } finally {
                GoldWidgetProvider.render(this)
                workers.remove(params.jobId, Thread.currentThread())
                jobFinished(params, false)
            }
        }
        workers[params.jobId] = worker
        worker.start()
        return true
    }

    /** Hệ thống dừng job giữa chừng (mất mạng…): xin chạy lại sau */
    override fun onStopJob(params: JobParameters): Boolean {
        workers.remove(params.jobId)?.interrupt()
        return true
    }

    companion object {
        private const val JOB_ID = 1
        private const val PERIODIC_JOB_ID = 2
        private const val EXTRA_MANUAL = "manual"
        private const val PERIOD_MS = 60 * 60 * 1000L

        /** Lấy số liệu một lần. [manual] = người dùng bấm, không tính là lần tự cập nhật */
        fun schedule(ctx: Context, manual: Boolean) {
            val job = JobInfo.Builder(JOB_ID, ComponentName(ctx, RefreshJob::class.java))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setExtras(PersistableBundle().apply { putInt(EXTRA_MANUAL, if (manual) 1 else 0) })
                .build()
            ctx.getSystemService(JobScheduler::class.java).schedule(job)
        }

        /** Bật lịch mỗi giờ nếu đã kết nối. Đang có lịch thì giữ nguyên: đặt lại sẽ tính giờ lại từ đầu */
        fun ensurePeriodic(ctx: Context) {
            if (Prefs.connection(ctx) == null) return
            val scheduler = ctx.getSystemService(JobScheduler::class.java)
            if (scheduler.getPendingJob(PERIODIC_JOB_ID) != null) return
            val job = JobInfo.Builder(PERIODIC_JOB_ID, ComponentName(ctx, RefreshJob::class.java))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(PERIOD_MS)
                .setPersisted(true)
                .build()
            scheduler.schedule(job)
        }

        /** Xoá kết nối thì thôi tự gọi */
        fun cancelPeriodic(ctx: Context) {
            ctx.getSystemService(JobScheduler::class.java).cancel(PERIODIC_JOB_ID)
        }
    }
}
