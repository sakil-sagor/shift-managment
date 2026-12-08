import { redirect } from "next/navigation";

const MembersPage = () => {
  redirect("/dashboard/users");
};

export default MembersPage;
