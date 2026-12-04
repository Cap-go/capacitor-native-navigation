package app.capgo.nativenavigation;

/** Geometry and timing for the snapshot page transition, kept free of Android views so it can be unit tested. */
public final class TransitionMotionSupport {

    /** How far the page underneath travels, as a fraction of the width. */
    public static final float PARALLAX = 0.3f;
    /** Black dim over the page underneath at its most covered. */
    public static final float DIM_ALPHA = 0.1f;

    private TransitionMotionSupport() {}

    public static final class Plan {

        /** Horizontal start offset of the incoming WebView. */
        public final float incomingStartX;
        /** Horizontal end offset of the outgoing snapshot. */
        public final float snapshotEndX;
        /** Push: the incoming page covers the snapshot. Pop: the snapshot slides off the incoming page. */
        public final boolean incomingOnTop;
        /** Stationary directions fade the snapshot away instead of sliding. */
        public final boolean crossfade;
        public final float dimFrom;
        public final float dimTo;

        Plan(float incomingStartX, float snapshotEndX, boolean incomingOnTop, boolean crossfade, float dimFrom, float dimTo) {
            this.incomingStartX = incomingStartX;
            this.snapshotEndX = snapshotEndX;
            this.incomingOnTop = incomingOnTop;
            this.crossfade = crossfade;
            this.dimFrom = dimFrom;
            this.dimTo = dimTo;
        }
    }

    public static boolean isStationary(String direction) {
        return "tab".equals(direction) || "root".equals(direction) || "none".equals(direction);
    }

    public static Plan plan(String direction, float width, boolean rtl) {
        if (isStationary(direction)) {
            return new Plan(0f, 0f, false, true, 0f, 0f);
        }
        // Right-to-left layouts push from the leading (left) edge.
        float sign = rtl ? -1f : 1f;
        if ("back".equals(direction)) {
            return new Plan(-sign * width * PARALLAX, sign * width, false, false, DIM_ALPHA, 0f);
        }
        return new Plan(sign * width, -sign * width * PARALLAX, true, false, 0f, DIM_ALPHA);
    }

    /**
     * Part of the outgoing snapshot, in its own coordinates, that the incoming page does not cover yet.
     * The snapshot sits above the WebView in the window, so a push clips it to this range instead of
     * drawing the incoming page underneath it. Returns {left, right}.
     */
    public static float[] uncoveredSnapshotRange(float incomingX, float snapshotX, float width, boolean rtl) {
        if (rtl) {
            float left = clamp(incomingX + width - snapshotX, 0f, width);
            return new float[] { left, width };
        }
        return new float[] { 0f, clamp(incomingX - snapshotX, 0f, width) };
    }

    private static float clamp(float value, float min, float max) {
        return Math.max(min, Math.min(max, value));
    }
}
