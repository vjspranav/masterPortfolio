import React from "react";
import { createChatBotMessage } from "react-chatbot-kit";
import HtmlCustomMessage from "./HtmlCustomMessage";

const config = {
  initialMessages: [
    createChatBotMessage(
      `Hi, I'm VJS, a software engineer at Apple. Ask me about my work, my past projects like StagOS, or how to get in touch.`
    ),
  ],
  botName: "VJS 3.0",
  customStyles: {
    botMessageBox: {
      backgroundColor: "#376B7E",
    },
    chatButton: {
      backgroundColor: "#5ccc9d",
    },
  },
  customComponents: {
    botChatMessage: (props) => {
      const { message } = props;
      return <HtmlCustomMessage data={message} />;
    },
  },
};

export default config;
