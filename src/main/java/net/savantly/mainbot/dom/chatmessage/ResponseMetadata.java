package net.savantly.mainbot.dom.chatmessage;

import lombok.Data;
import lombok.experimental.Accessors;

@Data
@Accessors(chain = true)
public class ResponseMetadata {
    private long responseTimeMs;
    private int sourceCount;
}
