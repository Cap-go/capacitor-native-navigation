package app.capgo.nativenavigation;

/** TalkBack text for tab items. */
public final class TabbarAccessibilitySupport {

    private TabbarAccessibilitySupport() {}

    /** True when a badge value is drawn. "0" and empty values hide the badge. */
    public static boolean isBadgeVisible(String badge) {
        return badge != null && !badge.isEmpty() && !"0".equals(badge);
    }

    /**
     * Content description for a tab: its title, or its id when the tab is icon-only, followed by the badge
     * so TalkBack reads "Inbox, 3".
     */
    public static String contentDescription(String title, String id, String badge) {
        String label = title != null && !title.trim().isEmpty() ? title : (id == null ? "" : id);
        if (!isBadgeVisible(badge)) {
            return label;
        }
        return label.isEmpty() ? badge : label + ", " + badge;
    }

    /** A badge animates in only when it was hidden before and is shown now. */
    public static boolean shouldAnimateBadgeIn(String previous, String current) {
        return !isBadgeVisible(previous) && isBadgeVisible(current);
    }
}
