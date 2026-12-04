package app.capgo.nativenavigation;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class TransitionMotionSupportTest {

    @Test
    public void forwardSlidesTheNewPageOverADimmedParallaxSnapshot() {
        TransitionMotionSupport.Plan plan = TransitionMotionSupport.plan("forward", 400f, false);
        assertEquals(400f, plan.incomingStartX, 0.001f);
        assertEquals(-120f, plan.snapshotEndX, 0.001f);
        assertTrue(plan.incomingOnTop);
        assertFalse(plan.crossfade);
        assertEquals(0f, plan.dimFrom, 0.001f);
        assertEquals(TransitionMotionSupport.DIM_ALPHA, plan.dimTo, 0.001f);
    }

    @Test
    public void backUncoversAPageThatUndims() {
        TransitionMotionSupport.Plan plan = TransitionMotionSupport.plan("back", 400f, false);
        assertEquals(-120f, plan.incomingStartX, 0.001f);
        assertEquals(400f, plan.snapshotEndX, 0.001f);
        assertFalse(plan.incomingOnTop);
        assertEquals(TransitionMotionSupport.DIM_ALPHA, plan.dimFrom, 0.001f);
        assertEquals(0f, plan.dimTo, 0.001f);
    }

    @Test
    public void rightToLeftMirrorsTheSlide() {
        TransitionMotionSupport.Plan forward = TransitionMotionSupport.plan("forward", 400f, true);
        assertEquals(-400f, forward.incomingStartX, 0.001f);
        assertEquals(120f, forward.snapshotEndX, 0.001f);
        TransitionMotionSupport.Plan back = TransitionMotionSupport.plan("back", 400f, true);
        assertEquals(120f, back.incomingStartX, 0.001f);
        assertEquals(-400f, back.snapshotEndX, 0.001f);
    }

    @Test
    public void stationaryDirectionsCrossfade() {
        for (String direction : new String[] { "tab", "root", "none" }) {
            TransitionMotionSupport.Plan plan = TransitionMotionSupport.plan(direction, 400f, false);
            assertTrue(plan.crossfade);
            assertEquals(0f, plan.incomingStartX, 0.001f);
            assertEquals(0f, plan.snapshotEndX, 0.001f);
        }
    }

    @Test
    public void pushClipsTheSnapshotToTheUncoveredStrip() {
        // Halfway: the new page's leading edge is at 200, the snapshot moved to -60.
        assertArrayEquals(new float[] { 0f, 260f }, TransitionMotionSupport.uncoveredSnapshotRange(200f, -60f, 400f, false), 0.001f);
        // Start: nothing is covered yet.
        assertArrayEquals(new float[] { 0f, 400f }, TransitionMotionSupport.uncoveredSnapshotRange(400f, 0f, 400f, false), 0.001f);
        // End: only the strip that parallax moved off-screen (x -120..0) is left uncovered.
        assertArrayEquals(new float[] { 0f, 120f }, TransitionMotionSupport.uncoveredSnapshotRange(0f, -120f, 400f, false), 0.001f);
    }

    @Test
    public void rightToLeftPushClipsFromTheOtherEdge() {
        // The new page comes from the left: its trailing edge is at -200 + 400 = 200, the snapshot moved to 60.
        assertArrayEquals(new float[] { 140f, 400f }, TransitionMotionSupport.uncoveredSnapshotRange(-200f, 60f, 400f, true), 0.001f);
    }
}
