import AuthLayout from "../auth/layout"
import SignInForm from "../auth/sign-in/signin-form"

const HomePage = () => {
  return (
    <div>
        <AuthLayout>
            <SignInForm />
        </AuthLayout>
    </div>
  )
}

export default HomePage