package app.capgo.nativenavigation;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class TabbarAccessibilitySupportTest {

    @Test
    public void contentDescriptionUsesTheTitle() {
        assertEquals("Inbox", TabbarAccessibilitySupport.contentDescription("Inbox", "inbox", null));
    }

    @Test
    public void iconOnlyTabsFallBackToTheId() {
        assertEquals("settings", TabbarAccessibilitySupport.contentDescription("", "settings", null));
        assertEquals("settings", TabbarAccessibilitySupport.contentDescription("  ", "settings", "0"));
    }

    @Test
    public void visibleBadgesAreRead() {
        assertEquals("Inbox, 3", TabbarAccessibilitySupport.contentDescription("Inbox", "inbox", "3"));
        assertEquals("Inbox", TabbarAccessibilitySupport.contentDescription("Inbox", "inbox", "0"));
        assertEquals("Inbox", TabbarAccessibilitySupport.contentDescription("Inbox", "inbox", ""));
    }

    @Test
    public void badgesAnimateInOnlyWhenTheyAppear() {
        assertTrue(TabbarAccessibilitySupport.shouldAnimateBadgeIn(null, "1"));
        assertTrue(TabbarAccessibilitySupport.shouldAnimateBadgeIn("0", "1"));
        assertFalse(TabbarAccessibilitySupport.shouldAnimateBadgeIn("1", "2"));
        assertFalse(TabbarAccessibilitySupport.shouldAnimateBadgeIn("1", null));
    }
}
