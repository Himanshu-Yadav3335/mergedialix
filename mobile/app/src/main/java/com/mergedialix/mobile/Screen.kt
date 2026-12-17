package com.mergedialix.mobile

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowInsets
import android.view.inputmethod.InputMethodManager
import android.widget.*

abstract class Screen : Activity() {
    protected val ink = Color.rgb(19, 32, 59)
    protected val muted = Color.rgb(83, 99, 125)
    protected val blue = Color.rgb(35, 76, 215)
    protected val tint = Color.rgb(232, 239, 255)
    protected val line = Color.rgb(221, 228, 241)
    protected val red = Color.rgb(177, 37, 64)
    protected lateinit var content: LinearLayout
    protected lateinit var scroll: ScrollView
    private lateinit var overlay: FrameLayout
    protected fun dp(n: Int) = (n * resources.displayMetrics.density).toInt()

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val root = FrameLayout(this)
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false)
            root.setOnApplyWindowInsetsListener { view, insets ->
                val sides = insets.getInsets(WindowInsets.Type.systemBars() or
                    WindowInsets.Type.ime() or WindowInsets.Type.displayCutout())
                view.setPadding(sides.left, sides.top, sides.right, sides.bottom)
                insets
            }
        }
        scroll = ScrollView(this).apply { isFillViewport = true }
        content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(32))
        }
        scroll.addView(content, MATCH_PARENT, WRAP_CONTENT)
        root.addView(scroll, MATCH_PARENT, MATCH_PARENT)
        overlay = FrameLayout(this).apply {
            isClickable = true
            setBackgroundColor(0x88F5F7FC.toInt())
            addView(ProgressBar(context), FrameLayout.LayoutParams(dp(40), dp(40), Gravity.CENTER))
            visibility = View.GONE
        }
        root.addView(overlay, MATCH_PARENT, MATCH_PARENT)
        setContentView(root)
    }

    protected fun loading(active: Boolean) {
        overlay.visibility = if (active) View.VISIBLE else View.GONE
        if (active) hideKeyboard()
    }

    protected fun hideKeyboard() {
        getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(content.windowToken, 0)
    }

    protected fun panel(fill: Int, stroke: Int = fill, radius: Int = 14) = GradientDrawable().apply {
        setColor(fill)
        setStroke(dp(1), stroke)
        cornerRadius = dp(radius).toFloat()
    }

    protected fun <T : View> LinearLayout.place(view: T, gap: Int = 0, weight: Float = 0f): T {
        val width = when {
            orientation == LinearLayout.VERTICAL -> MATCH_PARENT
            weight > 0f -> 0
            else -> WRAP_CONTENT
        }
        val params = LinearLayout.LayoutParams(width, WRAP_CONTENT, weight)
        if (orientation == LinearLayout.VERTICAL) params.topMargin = dp(gap) else params.marginStart = dp(gap)
        addView(view, params)
        return view
    }

    protected fun LinearLayout.row(gap: Int = 0) = place(LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
    }, gap)

    protected fun LinearLayout.card(gap: Int = 14) = place(LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        background = panel(Color.WHITE, line, 18)
        setPadding(dp(18), dp(17), dp(18), dp(17))
    }, gap)

    protected fun LinearLayout.label(value: String, size: Int = 14, color: Int = ink,
                                      bold: Boolean = false, gap: Int = 0, weight: Float = 0f) =
        place(TextView(context).apply {
            text = value
            textSize = size.toFloat()
            setTextColor(color)
            if (bold) typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            setLineSpacing(dp(2).toFloat(), 1f)
        }, gap, weight)

    protected fun LinearLayout.action(title: String, primary: Boolean = false, gap: Int = 0,
                                       weight: Float = 0f, handler: () -> Unit) =
        place(Button(context).apply {
            text = title
            isAllCaps = false
            textSize = 14f
            minHeight = dp(48)
            minimumWidth = 0
            minWidth = 0
            setPadding(dp(14), dp(10), dp(14), dp(10))
            stateListAnimator = null
            background = panel(if (primary) blue else tint, radius = 12)
            setTextColor(if (primary) Color.WHITE else blue)
            setOnClickListener { handler() }
        }, gap, weight)

    protected fun LinearLayout.input(prompt: String, type: Int, gap: Int = 6, weight: Float = 0f) =
        place(EditText(context).apply {
            hint = prompt
            inputType = type
            textSize = 16f
            setSingleLine()
            isSaveEnabled = false
            setTextColor(ink)
            setHintTextColor(muted)
            background = panel(Color.WHITE, line, 12)
            setPadding(dp(13), dp(13), dp(13), dp(13))
        }, gap, weight)

    protected fun header(): LinearLayout {
        hideKeyboard()
        content.removeAllViews()
        scroll.scrollTo(0, 0)
        return content.row().apply {
            addView(ImageView(context).apply { setImageResource(R.drawable.brand) }, dp(36), dp(36))
            label("Mergedialix", 20, ink, true, 9, 1f)
        }
    }
}
