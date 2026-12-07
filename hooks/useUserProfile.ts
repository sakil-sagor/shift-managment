import { useSession } from "@/lib/auth-client";
import { ExerciseSetupVideo, UserProfile, UserReward } from "@/lib/dataTypes";
import { useQuery } from "@tanstack/react-query";

// Extended type for user videos with stats
interface UserVideoWithStats extends ExerciseSetupVideo {
  views: number;
  likes: number;
  rating: number;
}

export const useUserProfile = () => {
  const { data: session } = useSession();

  const userId = session?.user?.id;

  const {
    data: user,
    error: userError,
    isPending: isUserLoading,
    refetch: refetchUser,
  } = useQuery<UserProfile>({
    queryKey: ["/api/users/me"],
    enabled: !!userId,
  });

  const {
    data: libVideos = [],
    error: libError,
    isPending: isLibLoading,
    refetch: refetchLibVideos,
  } = useQuery<ExerciseSetupVideo[]>({
    queryKey: ["/api/exercise-library/videos"],
    enabled: !!userId,
  });

  const {
    data: userVideosResponse,
    error: videosError,
    isPending: isVideosLoading,
    refetch: refetchVideos,
  } = useQuery<{ data: UserVideoWithStats[] }>({
    queryKey: ["/api/exercise-setup/user-videos"],
    enabled: !!userId,
  });

  const {
    data: rewardsResponse,
    error: rewardsError,
    isPending: isRewardsLoading,
    refetch: refetchRewards,
  } = useQuery<{ data: UserReward[] }>({
    queryKey: [`/api/users/${userId}/rewards`],
    enabled: !!userId,
  });

  const videos = userVideosResponse?.data ?? [];
  const rewards = rewardsResponse?.data ?? [];

  // stats calculate
  const totalViews = videos.reduce(
    (acc: number, v: UserVideoWithStats) => acc + v.views,
    0,
  );
  const totalLikes = videos.reduce(
    (acc: number, v: UserVideoWithStats) => acc + v.likes,
    0,
  );
  const avgRating =
    videos.length > 0
      ? Number(
          (
            videos.reduce(
              (acc: number, v: UserVideoWithStats) => acc + v.rating,
              0,
            ) / videos.length
          ).toFixed(1),
        )
      : 0;

  const stats = {
    totalVideos: videos.length,
    totalViews,
    totalLikes,
    avgRating,
  };

  // Combined refetch function to refresh all data
  const mutate = async () => {
    await Promise.all([
      refetchUser(),
      refetchLibVideos(),
      refetchVideos(),
      refetchRewards(),
    ]);
  };

  return {
    user,
    libVideos,
    videos,
    rewards,
    stats,
    isLoading:
      isUserLoading || isLibLoading || isVideosLoading || isRewardsLoading,
    error: userError || libError || videosError || rewardsError,
    mutate,
  };
};
