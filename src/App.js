import React from "react";
import "./App.css";

import Main from "./containers/Main";
import ChatWidget from "./chat/ChatWidget";
import { ThemeProvider } from "styled-components";
import { chosenTheme } from "./theme";
import { GlobalStyles } from "./global";

function App() {
  return (
    <ThemeProvider theme={chosenTheme}>
      <>
        <GlobalStyles />
        <div>
          <Main theme={chosenTheme} />
          <ChatWidget />
        </div>
      </>
    </ThemeProvider>
  );
}

export default App;
