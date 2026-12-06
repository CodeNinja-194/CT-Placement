import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ConfigProvider, App as AntApp } from 'antd';
import enGB from 'antd/locale/en_GB';
import 'dayjs/locale/en-gb';
import App from './App';
import { AuthProvider } from './auth';
import './styles.css';

const theme = {
  token: {
    colorPrimary: '#1a56db',
    colorSuccess: '#2f9e44',
    colorWarning: '#e8590c',
    colorError: '#e03131',
    borderRadius: 8,
    fontFamily: "Inter, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
    colorBgLayout: '#f6f7f9',
  },
  components: { Menu: { itemBorderRadius: 8, itemHeight: 38 }, Card: { headerFontSize: 14 } },
};

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ConfigProvider theme={theme} locale={enGB}>
      <AntApp>
        <BrowserRouter>
          <AuthProvider>
            <App />
          </AuthProvider>
        </BrowserRouter>
      </AntApp>
    </ConfigProvider>
  </React.StrictMode>,
);
