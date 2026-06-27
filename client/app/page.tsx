import ChatComponent from "./components/chat";
import FileUploadComponent from "./components/file-upload";

export default function Home() {
  return (
    <div>
      <div className="flex min-h-screen w-screen">
        <div className="w-[30vw] min-h-screen flex justify-center items-center">
          <FileUploadComponent/>
        </div>
        <div className="w-[70vw] min-h-screen border-l-2">
          <ChatComponent/>
        </div>
      </div>
    </div>
  );
}
